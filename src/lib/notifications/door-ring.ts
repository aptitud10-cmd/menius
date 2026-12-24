/**
 * Timbre repetido de "Estoy afuera" (Pedro 12-24: el cliente dormido no oye un
 * solo aviso). Mientras el repartidor sigue en la puerta y el cliente no
 * respondió, se le vuelve a mandar el aviso con el timbre de 28 s.
 *
 * Lo dispara la consulta que la app del repartidor ya hace cada 30 s
 * (GET /api/driver/order) y la acción notify_outside: el servidor solo no puede
 * esperar un minuto (Vercel congela la función después de responder).
 *
 * Para cuando el cliente responde (customer_coming_at: abrió el seguimiento o
 * tocó "Ya voy"), el pedido se cierra, el repartidor marca un problema o se
 * cumplen las repeticiones.
 */
import { checkRateLimitAsync } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';

const logger = createLogger('door-ring');

/** Primer repique a partir de este tiempo en la puerta. */
export const DOOR_RING_FIRST_MS = 45_000;
/** Entre repiques (la app consulta cada 30 s: en la práctica, cada minuto). */
export const DOOR_RING_GAP_SEC = 50;
/** Repiques además del primer aviso (5 timbres en total). */
export const DOOR_RING_MAX = 4;
/** Después de esto el repartidor ya llamó o marcó un problema: no se insiste. */
export const DOOR_RING_GIVE_UP_MS = 6 * 60_000;

export interface DoorRingOrder {
  id: string;
  status: string;
  order_type: string | null;
  order_number: string;
  customer_locale: string | null;
  customer_token: string | null;
  driver_at_door_at: string | null;
  driver_delivered_at: string | null;
  driver_issue: string | null;
  customer_coming_at: string | null;
  restaurants: { name: string; slug: string; locale: string | null; notifications_enabled: boolean | null } | null;
}

const CLOSED = ['delivered', 'completed', 'cancelled', 'served'];

/** ¿Toca otro timbre ahora? (sin contar el límite de frecuencia). */
export function doorRingDue(o: DoorRingOrder, now: number): boolean {
  if (o.order_type !== 'delivery' || CLOSED.includes(o.status)) return false;
  if (!o.driver_at_door_at || o.driver_delivered_at || o.driver_issue || o.customer_coming_at) return false;
  if (!o.restaurants || o.restaurants.notifications_enabled === false) return false;
  const since = now - new Date(o.driver_at_door_at).getTime();
  return Number.isFinite(since) && since >= DOOR_RING_FIRST_MS && since <= DOOR_RING_GIVE_UP_MS;
}

/**
 * Manda el repique si toca. Se espera antes de responder (con tope de 4 s): el
 * push que sale después de responder se congela en Vercel. Nunca lanza.
 */
export async function maybeRingDoorAgain(o: DoorRingOrder): Promise<boolean> {
  try {
    if (!doorRingDue(o, Date.now())) return false;
    // Ventana corta = un repique por minuto; la larga cuenta el total por puerta.
    const gap = await checkRateLimitAsync(`door-ring:${o.id}`, { limit: 1, windowSec: DOOR_RING_GAP_SEC });
    if (!gap.allowed) return false;
    const total = await checkRateLimitAsync(`door-ring-n:${o.id}:${o.driver_at_door_at}`, { limit: DOOR_RING_MAX, windowSec: 1800 });
    if (!total.allowed) return false;

    const r = o.restaurants!;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    const trackUrl = `${appUrl}/${r.slug}/orden/${o.order_number}${o.customer_token ? `?t=${o.customer_token}` : ''}`;
    const locale = o.customer_locale || r.locale || 'es';
    const { sendPushToOrder, sendExpoPushToOrder, getStatusPushPayload } = await import('./push');
    const payload = getStatusPushPayload('at_door_again', o.order_number, r.name, trackUrl, locale, 'delivery');
    await Promise.race([
      Promise.allSettled([sendPushToOrder(o.id, payload), sendExpoPushToOrder(o.id, payload)]),
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ]);
    logger.info('door ring again', { orderId: o.id, remaining: total.remaining });
    return true;
  } catch (err) {
    logger.error('door ring failed', { orderId: o.id, error: err instanceof Error ? err.message : String(err) });
    return false;
  }
}
