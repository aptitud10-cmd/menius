/**
 * Tiempos límite de pedidos abiertos (reglas en lib/orders/order-timeouts.ts).
 * Reemplaza a auto-complete-pickup, que solo cubría pickups en Listo y en
 * producción no cerró ninguno.
 *
 * - Sin aceptar NOT_ACCEPTED_MINS (10) → cancelado ('not_accepted') + aviso al cliente
 *   (seguimiento en vivo, push y email). El stock y los puntos vuelven solos
 *   (triggers de cancelación en la base).
 * - Sin aceptar NOT_ACCEPTED_MINS y YA PAGADO con Stripe → cancelado + reembolso total
 *   (Fase C). Primero se cancela con guarda de estado (si el mostrador lo
 *   acepta en ese mismo segundo, no se toca) y después se reembolsa. Si Stripe
 *   falla, el pedido queda cancelado y pagado: se reintenta en cada vuelta.
 * - Aceptado y olvidado → cerrado en silencio ('auto_closed').
 * - Pickup en Listo 30 min → dado por retirado ('pickup_done'), en silencio; entra
 *   en el email de reseña. Ya no hay recordatorio "tu pedido te espera" a los
 *   20 min: en el mostrador nadie marca "recogido" y le llegaba a todos.
 *
 * - Pausa automática (2026-12-12, como "Store paused" de Uber Eats): si un pedido
 *   reciente se cancela por no aceptado, la tienda deja de recibir pedidos hasta
 *   que alguien toque "Reanudar pedidos" en el Counter (máx. 24 h) y el dueño
 *   recibe un email. Si ya estaba pausada, no se toca.
 *
 * Corre cada minuto (vercel.json; cada 10 hasta el 2026-12-22, y un pedido de
 * "15 min" se cancelaba en realidad entre los 15 y los 25) y SIEMPRE deja una línea en el log, para
 * poder confirmar que corre (el anterior solo escribía si cerraba algo).
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { broadcastOrderUpdate } from '@/lib/realtime/broadcast-order';
import { OPEN_ORDER_STATUSES } from '@/lib/order-state';
import { captureError } from '@/lib/error-reporting';
import { getStoreOverrides } from '@/lib/store-overrides';
import { refundStripePayment, isAlreadyRefundedError, refundRetryKey, hasFailedRefund, paymentBelongsToOrder } from '@/lib/payments/stripe-refund';
import {
  classifyTimeout,
  needsRefundRetry,
  NOT_ACCEPTED_REASON,
  NOT_ACCEPTED_MINS,
  AUTO_CLOSED_REASON,
  PICKUP_DONE_REASON,
  type TimeoutOrder,
} from '@/lib/orders/order-timeouts';

const logger = createLogger('order-timeouts', { report: true });
const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://menius.app';
/** Tope de la pausa automática: si nadie la levanta, la tienda vuelve sola al día siguiente. */
const AUTO_PAUSE_MAX_MS = 24 * 60 * 60_000;

type Row = TimeoutOrder & {
  id: string;
  order_number: string;
  restaurant_id: string;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  driver_tracking_token: string | null;
  payment_intent_id: string | null;
  stripe_account_id: string | null;
  total: number | string | null;
};

type Db = ReturnType<typeof createAdminClient>;

/**
 * Reembolso total de un pedido no aceptado. Idempotente: misma clave por
 * PaymentIntent, y "ya reembolsado" cuenta como éxito. Devuelve true si el
 * pedido quedó marcado 'refunded'.
 */
async function refundNotAccepted(db: Db, o: { id: string; order_number: string; payment_intent_id: string; stripe_account_id: string | null }): Promise<boolean> {
  try {
    // Direct charge: el reembolso sale de la cuenta Stripe que cobró el pedido.
    if (!o.stripe_account_id) throw new Error('paid order without stripe_account_id');
    // La fila no alcanza como prueba: el cobro tiene que ser de este pedido.
    if (!(await paymentBelongsToOrder(o.payment_intent_id, o.stripe_account_id, o.id))) {
      throw new Error('payment does not belong to order (PI metadata.order_id mismatch)');
    }
    const refund = await refundStripePayment(o.payment_intent_id, o.stripe_account_id, {
      reason: 'requested_by_customer',
      // Clave por hora: un rechazo por saldo se reintenta de verdad cada hora.
      idempotencyKey: refundRetryKey('not-accepted-refund', o.payment_intent_id),
      metadata: { order_id: o.id, reason: NOT_ACCEPTED_REASON },
    });
    if (refund.status === 'failed' || refund.status === 'canceled') {
      throw new Error(`refund ${refund.id} ${refund.status}`);
    }
  } catch (err) {
    if (!isAlreadyRefundedError(err)) {
      logger.error('not-accepted refund FAILED: customer paid, order cancelled, money not returned yet', {
        orderId: o.id, orderNumber: o.order_number, error: err instanceof Error ? err.message : String(err),
      });
      captureError(err, { route: '/api/cron/order-timeouts', orderId: o.id, step: 'not-accepted-refund' });
      return false;
    }
  }
  const { error } = await db
    .from('orders')
    .update({ payment_status: 'refunded', updated_at: new Date().toISOString() })
    .eq('id', o.id)
    .eq('payment_status', 'paid');
  if (error) {
    // El dinero ya volvió; la próxima vuelta lo reintenta y Stripe dirá "ya reembolsado".
    logger.error('refund ok but DB update failed', { orderId: o.id, error: error.message });
    return false;
  }
  return true;
}

/**
 * Pausa la tienda por un pedido no aceptado y avisa al dueño. Solo si no estaba
 * pausada (una pausa a mano más larga no se acorta, y no se manda un email por
 * cada pedido perdido). Devuelve true si la pausó.
 */
async function autoPause(db: Db, restaurantId: string, orderNumber: string, now: number): Promise<boolean> {
  // La demo de los revisores no se pausa: nadie atiende su Counter.
  const { data: store } = await db.from('restaurants').select('slug').eq('id', restaurantId).maybeSingle();
  if (store?.slug && getStoreOverrides(store.slug as string).demoStore) return false;

  const { data, error } = await db
    .from('restaurants')
    .update({ orders_paused_until: new Date(now + AUTO_PAUSE_MAX_MS).toISOString(), orders_paused_reason: 'missed_order' })
    .eq('id', restaurantId)
    .or(`orders_paused_until.is.null,orders_paused_until.lt.${new Date(now).toISOString()}`)
    .select('name, slug, locale, timezone, notification_email, notifications_enabled');
  if (error) {
    logger.error('auto-pause failed', { restaurantId, error: error.message });
    return false;
  }
  const r = data?.[0];
  if (!r) return false; // ya estaba pausada

  const name = (r.name as string | null) ?? (r.slug as string | null) ?? 'MENIUS';
  const tz = (r.timezone as string | null) || 'UTC';
  const locale = r.locale === 'en' ? 'en' : 'es';
  let at: string;
  try {
    at = new Date(now).toLocaleTimeString(locale === 'en' ? 'en-US' : 'es', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  } catch {
    at = new Date(now).toISOString().slice(11, 16) + ' UTC';
  }
  if (r.notification_email && r.notifications_enabled !== false) {
    try {
      const { sendEmail, buildAutoPausedEmail } = await import('@/lib/notifications/email');
      const { subject, html } = buildAutoPausedEmail({ restaurantName: name, orderNumber, at, counterUrl: `${BASE_URL}/counter`, locale });
      await sendEmail({ to: r.notification_email as string, subject, html });
    } catch (err) {
      logger.warn('auto-pause email failed', { restaurantId, error: err instanceof Error ? err.message : String(err) });
    }
  }
  try {
    const { createAlert } = await import('@/lib/dev-tool/alerts');
    await createAlert({
      source: 'counter',
      severity: 'warning',
      title: `Pedidos en pausa automática · ${name}`,
      description: `El pedido #${orderNumber} no se aceptó en ${NOT_ACCEPTED_MINS} min (${at}, ${tz}). Tienda pausada hasta que la reanuden (máx. 24 h).`,
      store_slug: (r.slug as string | null) ?? undefined,
    });
  } catch { /* la alerta interna no frena el cron */ }
  return true;
}

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = createAdminClient();
  const now = Date.now();

  const { data, error } = await db
    .from('orders')
    .select('id, order_number, restaurant_id, status, order_type, payment_method, payment_status, payment_intent_id, stripe_account_id, scheduled_for, created_at, updated_at, prepared_at, customer_arrived_at, customer_name, customer_email, customer_phone, driver_tracking_token, total')
    .in('status', OPEN_ORDER_STATUSES)
    .order('created_at', { ascending: true })
    .limit(500);

  if (error) {
    logger.error('fetch failed', { error: error.message });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const cancelled: string[] = [];
  const closed: string[] = [];
  const failed: string[] = [];
  const refunded: string[] = [];
  const refundFailed: string[] = [];
  const refundNeedsHuman: string[] = [];
  // Restaurante → pedido reciente que se perdió sin aceptar (para la pausa automática).
  const missed = new Map<string, string>();

  // Reintentos: cancelados por no aceptados que siguen cobrados (Stripe falló
  // en una vuelta anterior). Ventana de 30 días: más atrás ya es caso manual.
  const { data: stuck, error: stuckErr } = await db
    .from('orders')
    .select('id, order_number, status, payment_status, cancellation_reason, payment_intent_id, stripe_account_id')
    .eq('status', 'cancelled')
    .eq('payment_status', 'paid')
    .eq('cancellation_reason', NOT_ACCEPTED_REASON)
    .gte('updated_at', new Date(now - 30 * 24 * 60 * 60_000).toISOString())
    .order('updated_at', { ascending: false })
    .limit(50);
  if (stuckErr) logger.error('refund retry fetch failed', { error: stuckErr.message });
  for (const o of stuck ?? []) {
    if (!needsRefundRetry(o)) continue;
    // Si el banco ya rechazó un reembolso (tarjeta cerrada, perdida…), volver
    // a mandarlo a la misma tarjeta falla igual y se repetía todos los días.
    // Lo resuelve una persona: refund.failed ya mandó el email a los admins.
    try {
      if (o.stripe_account_id && await hasFailedRefund(o.payment_intent_id as string, o.stripe_account_id)) {
        refundNeedsHuman.push(o.order_number);
        continue;
      }
    } catch (err) {
      logger.warn('refund list failed — retry skipped this round', { orderId: o.id, error: err instanceof Error ? err.message : String(err) });
      continue;
    }
    const ok = await refundNotAccepted(db, { id: o.id, order_number: o.order_number, payment_intent_id: o.payment_intent_id as string, stripe_account_id: o.stripe_account_id ?? null });
    (ok ? refunded : refundFailed).push(o.order_number);
  }

  for (const o of (data ?? []) as Row[]) {
    const action = classifyTimeout(o, now);
    if (!action) continue;

    const cancels = action.kind === 'cancel_not_accepted' || action.kind === 'refund_not_accepted';
    const to = cancels ? 'cancelled' : action.kind === 'pickup_done' ? 'delivered' : action.to;
    const reason = cancels ? NOT_ACCEPTED_REASON : action.kind === 'pickup_done' ? PICKUP_DONE_REASON : AUTO_CLOSED_REASON;
    const stamp = new Date().toISOString();

    // Cambio de sistema, fuera de la máquina de estados del personal (como el
    // cron anterior): p. ej. 'almost_ready' → 'delivered' no es un botón del
    // Counter. El .eq('status') evita pisar un cambio hecho mientras tanto; en
    // un pedido pagado también exige que siga pagado (no reembolsado a mano).
    let update = db
      .from('orders')
      .update({ status: to, updated_at: stamp, cancellation_reason: reason })
      .eq('id', o.id)
      .eq('status', o.status);
    if (action.kind === 'refund_not_accepted') update = update.eq('payment_status', 'paid');
    const { data: rows, error: upErr } = await update.select('id');

    if (upErr) {
      failed.push(o.order_number);
      logger.error('update failed', { orderId: o.id, error: upErr.message });
      continue;
    }
    if (!rows?.length) continue; // el mostrador lo movió justo ahora

    (cancels ? cancelled : closed).push(o.order_number);

    // Cierre en silencio: no pasa por notifyStatusChange, que es quien borra los
    // identificadores de avisos al terminar (lo promete la política de privacidad).
    if (!cancels) {
      const gone = await Promise.all([
        db.from('app_order_push').delete().eq('order_id', o.id),
        db.from('push_subscriptions').delete().eq('order_id', o.id),
      ]);
      for (const g of gone) if (g.error) logger.warn('push cleanup failed', { orderId: o.id, error: g.error.message });
    }

    // Reembolso antes del aviso: el email lee payment_status y dice
    // "reembolsado" o "reembolso en camino" según cómo quedó.
    if (action.kind === 'refund_not_accepted' && o.payment_intent_id) {
      const ok = await refundNotAccepted(db, { id: o.id, order_number: o.order_number, payment_intent_id: o.payment_intent_id, stripe_account_id: o.stripe_account_id });
      (ok ? refunded : refundFailed).push(o.order_number);
    }

    const { error: histErr } = await db.from('order_status_history').insert({
      order_id: o.id,
      from_status: o.status,
      to_status: to,
      note: reason,
    });
    if (histErr) logger.warn('history insert failed', { orderId: o.id, error: histErr.message });

    await broadcastOrderUpdate(o.id, to).catch(() => {});

    if (o.driver_tracking_token) {
      const { evictTokenCache } = await import('@/lib/tracking/token-cache');
      await evictTokenCache(o.driver_tracking_token.slice(0, 16)).catch(() => {});
    }

    // Puntos de lealtad, igual que cuando el personal lo cierra a mano
    // (updateOrderStatus en lib/actions/restaurant.ts): delivered/completed.
    // En Buccaneer nadie marca "recogido": sin esto, esos pedidos no sumaban.
    // earnLoyaltyPoints es idempotente por pedido; un fallo no frena el cron.
    if (to === 'delivered' || to === 'completed') {
      try {
        const { earnLoyaltyPoints } = await import('@/lib/loyalty/earn');
        await earnLoyaltyPoints({
          restaurantId: o.restaurant_id,
          customerName: o.customer_name ?? '',
          customerPhone: o.customer_phone,
          customerEmail: o.customer_email,
          orderTotal: Number(o.total) || 0,
          orderId: o.id,
        });
      } catch (err) {
        logger.warn('loyalty earn failed', { orderId: o.id, error: err instanceof Error ? err.message : String(err) });
      }
    }

    // Mesa (QR) no pausa la tienda: en el salón a veces sirven sin tocar "Aceptar".
    if (cancels && action.notify && o.order_type !== 'dine_in' && !missed.has(o.restaurant_id)) missed.set(o.restaurant_id, o.order_number);

    if (cancels && action.notify) {
      try {
        const { notifyStatusChange } = await import('@/lib/notifications/order-notifications');
        await notifyStatusChange({
          orderId: o.id,
          orderNumber: o.order_number,
          restaurantId: o.restaurant_id,
          status: 'cancelled',
          customerName: o.customer_name ?? '',
          customerEmail: o.customer_email || undefined,
          customerPhone: o.customer_phone || undefined,
          orderType: o.order_type || undefined,
        });
      } catch (err) {
        logger.warn('notify failed', { orderId: o.id, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  const paused: string[] = [];
  for (const [restaurantId, orderNumber] of missed) {
    try {
      if (await autoPause(db, restaurantId, orderNumber, now)) paused.push(restaurantId);
    } catch (err) {
      // La pausa es un extra: nunca tira abajo la vuelta (los pedidos ya se cancelaron y avisaron).
      logger.error('auto-pause threw', { restaurantId, error: err instanceof Error ? err.message : String(err) });
    }
  }

  logger.info('order-timeouts done', {
    open: data?.length ?? 0,
    cancelled: cancelled.length,
    closed: closed.length,
    failed: failed.length,
    refunded: refunded.length,
    refundFailed: refundFailed.length,
    autoPaused: paused.length,
    ...(refundFailed.length ? { refundFailedOrders: refundFailed } : {}),
    ...(refundNeedsHuman.length ? { refundNeedsHumanOrders: refundNeedsHuman } : {}),
    ...(cancelled.length ? { cancelledOrders: cancelled } : {}),
    ...(closed.length ? { closedOrders: closed } : {}),
  });
  return NextResponse.json({ cancelled, closed, failed, refunded, refundFailed, refundNeedsHuman, autoPaused: paused });
}
