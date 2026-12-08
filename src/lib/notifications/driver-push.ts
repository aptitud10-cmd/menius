/**
 * Aviso "Te asignaron" a la app nativa del repartidor (servicio de push de Expo).
 *
 * Expo reenvía a FCM (Android) o APNs (iOS) según el token: el servidor no
 * necesita credenciales de Firebase ni de Apple (viven en EAS). Si el proyecto
 * de Expo tiene "push security" activada, hace falta EXPO_ACCESS_TOKEN.
 *
 * Nunca lanza: asignar un pedido no puede fallar porque el aviso falló. El
 * resultado le dice al Counter qué mostrar ("le avisamos" / "no tiene la app").
 */

import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';

const logger = createLogger('driver-push');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const TIMEOUT_MS = 6000;

/** sent = al menos un teléfono lo recibió en Expo; no_device = nunca abrió la app vinculada. */
export type DriverPushResult = 'sent' | 'no_device' | 'failed';

/** Canal Android con sonido de alarma: lo crea la app (lib/push.ts) con este id. */
export const DRIVER_OFFER_CHANNEL = 'asignaciones';

export interface DriverOfferPush {
  orderId: string;
  orderNumber: string | null;
  address: string | null;
  restaurantName: string | null;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/** "ORD-261205-004" → "#004" (lo que el repartidor ve en el ticket). */
export function shortOrderNumber(n: string | null): string {
  if (!n) return '';
  const tail = n.split('-').pop() ?? n;
  return `#${tail}`;
}

export function isExpoPushToken(t: unknown): t is string {
  return typeof t === 'string' && t.length <= 200 && /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/.test(t);
}

export type DriverLang = 'es' | 'en';

export async function sendDriverOfferPush(driverId: string, offer: DriverOfferPush): Promise<DriverPushResult> {
  const num = shortOrderNumber(offer.orderNumber);
  const where = [offer.address, offer.restaurantName].filter(Boolean).join(' · ');
  return sendDriverPush(driverId, (lang) => ({
    title:
      lang === 'en'
        ? num ? `New order ${num}` : 'New order for you'
        : num ? `Te asignaron el ${num}` : 'Te asignaron un pedido',
    body: where || (lang === 'en' ? 'Open the app to accept it' : 'Abre la app para aceptarlo'),
    // La app relee sus pedidos al recibirlo; no confía en este payload.
    data: { type: 'offer', orderId: offer.orderId },
  }));
}

/**
 * "#042 está listo" (maqueta 24 de la app): la cocina lo marcó listo y el
 * repartidor asignado todavía no lo recogió. Pasa por el mostrador a buscarlo.
 */
export async function sendDriverReadyPush(
  driverId: string,
  ready: { orderId: string; orderNumber: string | null; restaurantName: string | null },
): Promise<DriverPushResult> {
  const num = shortOrderNumber(ready.orderNumber);
  const r = ready.restaurantName;
  return sendDriverPush(driverId, (lang) =>
    lang === 'en'
      ? {
          title: num ? `${num} is ready` : 'Your order is ready',
          body: r ? `Pick it up at the ${r} counter` : 'Pick it up at the counter',
          data: { type: 'ready', orderId: ready.orderId },
        }
      : {
          title: num ? `${num} está listo` : 'Tu pedido está listo',
          body: r ? `Pasa por el mostrador de ${r} a buscarlo` : 'Pasa por el mostrador a buscarlo',
          data: { type: 'ready', orderId: ready.orderId },
        },
  );
}

async function sendDriverPush(
  driverId: string,
  // Cada teléfono recibe el aviso en su idioma (driver_push_tokens.locale; sin dato = español).
  build: (lang: DriverLang) => { title: string; body: string; data: Record<string, string> },
): Promise<DriverPushResult> {
  try {
    const admin = createAdminClient();
    const { data: rows, error } = await admin
      .from('driver_push_tokens')
      .select('expo_token, locale')
      .eq('driver_id', driverId);
    if (error) {
      logger.error('push tokens read failed', { error: error.message });
      return 'failed';
    }
    const valid = (rows ?? []).filter((r) => isExpoPushToken(r.expo_token));
    const tokens = valid.map((r) => r.expo_token as string);
    if (tokens.length === 0) return 'no_device';

    const messages = valid.map((r) => {
      const push = build(r.locale === 'en' ? 'en' : 'es');
      return {
        to: r.expo_token as string,
        title: push.title,
        body: push.body,
        sound: 'default',
        priority: 'high',
        channelId: DRIVER_OFFER_CHANNEL,
        data: push.data,
      };
    });

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;

    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      logger.error('expo push http error', { status: res.status });
      return 'failed';
    }
    const json = (await res.json()) as { data?: ExpoTicket[] };
    const tickets = Array.isArray(json.data) ? json.data : [];

    // Teléfono desinstalado / token vencido: se borra para no seguir diciendo "le avisamos".
    const dead = tokens.filter((_, i) => tickets[i]?.status === 'error' && tickets[i]?.details?.error === 'DeviceNotRegistered');
    if (dead.length) {
      await admin.from('driver_push_tokens').delete().in('expo_token', dead);
    }
    const ok = tickets.some((t) => t.status === 'ok');
    if (!ok) {
      logger.error('expo push rejected', { errors: tickets.map((t) => t.details?.error ?? 'unknown') });
      return dead.length === tokens.length ? 'no_device' : 'failed';
    }
    return 'sent';
  } catch (err: unknown) {
    logger.error('expo push failed', { error: err instanceof Error ? err.message : String(err) });
    return 'failed';
  }
}
