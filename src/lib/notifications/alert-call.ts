/**
 * Llamada automática de aviso (Twilio Voice), 2026-12-23.
 *
 * Cuando un pedido lleva CALL_FIRST_MINS sin aceptar (y de nuevo a los
 * CALL_SECOND_MINS), o la tablet del Counter se desconecta con la tienda abierta,
 * se llama a un teléfono con un mensaje grabado en inglés, como hace Uber Eats
 * con "your store is offline". La dispara el cron counter-offline (cada minuto).
 *
 * A quién se llama (callTarget):
 * 1. El "Teléfono para alertas" del restaurante (Ajustes → Notificaciones),
 *    si está prendido.
 * 2. Si no, en observación: las tiendas de ALERT_CALL_SLUGS llaman a
 *    ALERT_CALL_TO (el celular de Pedro), sin molestar al restaurante.
 * Sin las 3 variables de Twilio no se llama a nadie.
 */

import { createLogger } from '@/lib/logger';
import { NANP_E164 } from './alert-phone';

export { normalizeUsPhone, formatUsPhone } from './alert-phone';

const logger = createLogger('alert-call');

export const CALL_FIRST_MINS = 3;
export const CALL_SECOND_MINS = 6;
/** Como mucho una llamada cada 3 min por restaurante (varios pedidos juntos = una llamada). */
export const CALL_GAP_MINS = 3;
/**
 * La espera real entre llamadas: 3 min menos 30 s de margen. El cron corre cada
 * minuto y la llamada anterior se anota un instante después de que arrancó su
 * vuelta, así que a "3 min justos" la siguiente vuelta la frenaba por medio
 * segundo y la 2ª llamada salía un minuto tarde (prueba del 12-23: 7,6 en vez de 6).
 */
export const CALL_GAP_MS = CALL_GAP_MINS * 60_000 - 30_000;
/** Tope de llamadas por pedidos sin aceptar por restaurante en 24 h (un número mal puesto no llama sin fin). */
export const CALL_DAILY_CAP = 20;

export type CallEvent = 'alert_call_1' | 'alert_call_2';
export type CallKind = 'unaccepted' | 'offline' | 'test';

export type AlertCallConfig = {
  accountSid: string;
  authToken: string;
  from: string;
  /** Observación (Vercel): teléfono y tiendas que llaman ahí si no tienen el suyo. */
  watchTo: string | null;
  watchSlugs: Set<string>;
};

const E164 = /^\+[1-9]\d{7,14}$/;

/** Lee la configuración. null = faltan las llaves de Twilio o el número de salida: no se llama a nadie. */
export function alertCallConfig(env: Record<string, string | undefined> = process.env): AlertCallConfig | null {
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = env.TWILIO_AUTH_TOKEN?.trim();
  const from = env.TWILIO_CALL_FROM?.trim();
  if (!accountSid || !authToken || !from || !E164.test(from)) return null;
  const to = env.ALERT_CALL_TO?.trim();
  const watchTo = to && E164.test(to) ? to : null;
  const watchSlugs = new Set((env.ALERT_CALL_SLUGS ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  return { accountSid, authToken, from, watchTo, watchSlugs: watchTo ? watchSlugs : new Set() };
}

export type CallTargetRow = {
  slug: string | null;
  notifications_enabled: boolean | null;
  alert_call_enabled: boolean | null;
  alert_call_phone: string | null;
};

/** A qué teléfono se llama por este restaurante, o null si a ninguno. */
export function callTarget(r: CallTargetRow, cfg: AlertCallConfig): string | null {
  if (r.notifications_enabled === false) return null;
  if (r.alert_call_enabled && r.alert_call_phone && NANP_E164.test(r.alert_call_phone)) return r.alert_call_phone;
  if (cfg.watchTo && r.slug && cfg.watchSlugs.has(r.slug)) return cfg.watchTo;
  return null;
}

/** Qué llamada le toca a un pedido que lleva `waited` minutos, según las que ya se hicieron. */
export function dueCallEvent(waited: number, done: ReadonlySet<string>): CallEvent | null {
  if (waited >= CALL_SECOND_MINS && !done.has('alert_call_2')) return done.has('alert_call_1') ? 'alert_call_2' : 'alert_call_1';
  if (waited >= CALL_FIRST_MINS && !done.has('alert_call_1')) return 'alert_call_1';
  return null;
}

const MESSAGES: Record<CallKind, string> = {
  unaccepted: 'This is an automatic alert from MENIUS online ordering. You have a new order waiting to be accepted. Please check the tablet now.',
  offline: 'This is an automatic alert from MENIUS online ordering. Your order tablet is offline and cannot receive orders. Please check that it is on and connected to the internet.',
  test: 'This is a test call from MENIUS online ordering. If an order waits more than three minutes without being accepted, you will get a call like this one. Please save this number as MENIUS Alerts.',
};

/** Polly leía "MENIUS" mal: se le da la pronunciación ("MÉ-nius", como menu + s). */
const BRAND_SSML = '<phoneme alphabet="ipa" ph="ˈmɛnjəs">MENIUS</phoneme>';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** El mensaje se dice dos veces y la llamada corta sola. */
export function alertTwiml(kind: CallKind): string {
  const say = `<Say voice="Polly.Joanna" language="en-US">${esc(MESSAGES[kind]).replace('MENIUS', BRAND_SSML)}</Say>`;
  return `<Response><Pause length="1"/>${say}<Pause length="1"/>${say}</Response>`;
}

/** Pide la llamada a Twilio. Devuelve el SID de la llamada, o el motivo si Twilio la rechazó. */
export async function placeAlertCall(cfg: AlertCallConfig, to: string, kind: CallKind): Promise<{ ok: true; sid: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}/Calls.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: to, From: cfg.from, Twiml: alertTwiml(kind), Timeout: '30' }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { sid?: string; code?: number; message?: string };
    if (!res.ok || !body.sid) {
      const error = `twilio_${body.code ?? res.status}`;
      logger.warn('alert call rejected', { kind, status: res.status, code: body.code, message: body.message });
      return { ok: false, error };
    }
    return { ok: true, sid: body.sid };
  } catch (err) {
    logger.warn('alert call failed', { kind, error: err instanceof Error ? err.message : String(err) });
    return { ok: false, error: 'network' };
  }
}
