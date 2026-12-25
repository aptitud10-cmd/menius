import { sendTelegramAlert } from '@/lib/notifications/telegram';
import { sendEmail } from '@/lib/notifications/email';
import { alertCallConfig, placeAlertCall } from '@/lib/notifications/alert-call';
import { captureError } from '@/lib/error-reporting';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Aviso a quien opera MENIUS (no al restaurante): Telegram y correo siempre; llamada
 * a ALERT_CALL_TO si `call`. Devuelve los canales que salieron: [] = nadie se enteró.
 */
export async function alertOperator(a: {
  title: string;
  lines: string[];
  level: 'error' | 'info';
  call?: boolean;
}): Promise<string[]> {
  const to = process.env.ADMIN_ALERT_EMAIL || process.env.ADMIN_EMAIL || '';
  const cfg = a.call ? alertCallConfig() : null;
  const [telegram, email, call] = await Promise.all([
    // La hora en la clave: Telegram calla repetidos 10 min, y una segunda caída no es repetida.
    sendTelegramAlert([`<b>${esc(a.title)}</b>`, ...a.lines.map(esc)].join('\n'), a.level, `ops:${a.title}:${Date.now()}`),
    to
      ? sendEmail({
          to,
          subject: a.title,
          html: `<div style="font:16px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#111827"><p><strong>${esc(a.title)}</strong></p>${a.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>`,
        }).catch(() => false)
      : false,
    cfg?.watchTo ? placeAlertCall(cfg, cfg.watchTo, 'store_down', 'es') : null,
  ]);
  if (call && !call.ok) captureError(new Error(`store-down call failed: ${call.error}`), { route: '/api/cron/monitor-stores' });
  return [telegram && 'telegram', email && 'email', call?.ok && 'call'].filter((c): c is string => !!c);
}
