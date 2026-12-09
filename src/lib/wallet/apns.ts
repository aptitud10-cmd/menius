import 'server-only';
import http2 from 'node:http2';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { walletConfig } from './config';

const logger = createLogger('wallet');

/**
 * Le avisa a cada iPhone que tiene el pase de este pedido que hay una versión
 * nueva. El iPhone pide la tarjeta otra vez a /api/wallet/v1/passes/... y, si
 * cambió el campo del aviso, lo muestra en la pantalla de bloqueo.
 *
 * Mismo certificado que firma el pase; payload vacío; topic = Pass Type ID.
 * Nunca lanza: un aviso fallido no debe romper el cambio de estado.
 */
export async function pushWalletUpdate(orderId: string, opts?: { silent?: boolean }): Promise<void> {
  const cfg = walletConfig();
  if (!cfg) return;
  try {
    const db = createAdminClient();
    const { data: regs } = await db
      .from('wallet_pass_registrations')
      .select('id, push_token')
      .eq('order_id', orderId);
    if (!regs || regs.length === 0) return;

    // Marca el pase como cambiado (lo usa "passesUpdatedSince" de Apple).
    await db.from('wallet_pass_registrations').update({ pass_updated_at: new Date().toISOString() }).eq('order_id', orderId);
    // Recogido en pickup: la tarjeta cambia, pero sin despertar al iPhone (sin aviso).
    if (opts?.silent) return;

    const tokens = [...new Set(regs.map((r) => r.push_token as string))];
    const gone = await sendToApns(cfg.signerCert, cfg.signerKey, cfg.passTypeId, tokens);
    if (gone.length > 0) {
      await db.from('wallet_pass_registrations').delete().eq('order_id', orderId).in('push_token', gone);
    }
  } catch (err) {
    logger.warn('wallet push failed', { orderId, error: err instanceof Error ? err.message : String(err) });
  }
}

/** Devuelve los tokens que Apple dio por muertos (410 / BadDeviceToken). */
function sendToApns(cert: string, key: string, topic: string, tokens: string[]): Promise<string[]> {
  return new Promise((resolve) => {
    const gone: string[] = [];
    let pending = tokens.length;
    const client = http2.connect('https://api.push.apple.com', { cert, key });
    const finish = () => {
      if (--pending > 0) return;
      client.close();
      resolve(gone);
    };
    const timer = setTimeout(() => { client.destroy(); resolve(gone); }, 8000);
    client.on('error', (err) => {
      logger.warn('apns connection error', { error: err.message });
      clearTimeout(timer);
      client.destroy();
      resolve(gone);
    });
    client.on('close', () => clearTimeout(timer));
    for (const token of tokens) {
      const req = client.request({
        ':method': 'POST',
        ':path': `/3/device/${token}`,
        'apns-topic': topic,
        'content-type': 'application/json',
      });
      let status = 0;
      let body = '';
      req.on('response', (h) => { status = Number(h[':status']) || 0; });
      req.setEncoding('utf8');
      req.on('data', (d: string) => { body += d; });
      req.on('end', () => {
        if (status !== 200) {
          logger.warn('apns rejected', { status, body: body.slice(0, 200) });
          if (status === 410 || /BadDeviceToken|Unregistered/.test(body)) gone.push(token);
        }
        finish();
      });
      req.on('error', () => finish());
      req.end('{}');
    }
  });
}
