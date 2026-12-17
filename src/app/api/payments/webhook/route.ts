export const dynamic = 'force-dynamic';

import { afterResponse } from "@/lib/server/after-response";
import { broadcastOrderUpdate } from '@/lib/realtime/broadcast-order';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { getStripe, getPaymentsWebhookSecret } from '@/lib/stripe';
import { captureError } from '@/lib/error-reporting';
import { sendPaymentConfirmedNotifications } from '@/lib/notifications/order-notifications';
import { refundStripePayment, isAlreadyRefundedError, isStripePaymentIntent, refundRetryKey, hasFailedRefund, REFUND_SOURCE_KEY, REFUND_SOURCE_MENIUS } from '@/lib/payments/stripe-refund';
import { NOT_ACCEPTED_REASON } from '@/lib/orders/order-timeouts';
import { fillMissingCustomerEmail } from '@/lib/orders/fill-customer-email';
import { syncRefundedFromStripe } from '@/lib/payments/sync-refunded';
import { idOf, formatCents, findOrderForAlert, emailRestaurantOwner } from '@/lib/payments/admin-alerts';
import { handleDisputeCreated, handleDisputeClosed, handleEarlyFraudWarning, type DisputeLike } from '@/lib/payments/disputes';

const logger = createLogger('payments-webhook');

/*
 * Direct charges (2026-12-10): cada pago nace en la cuenta Stripe del
 * restaurante. Este endpoint es un destino "Connected accounts" en Stripe y
 * cada evento trae `event.account`. El dueño tiene el panel completo de Stripe
 * y podría crear un pago con metadata de otro pedido: por eso un evento solo
 * toca un pedido cuyo orders.stripe_account_id es la cuenta del evento.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ¿El pedido se cobra en esta cuenta Stripe? Lanza si la DB falla (Stripe reintenta). */
async function orderChargedIn(orderId: string, stripeAccount: string): Promise<boolean> {
  if (!UUID_RE.test(orderId)) return false;
  const { data, error } = await createAdminClient()
    .from('orders')
    .select('stripe_account_id')
    .eq('id', orderId)
    .maybeSingle();
  if (error) throw new Error(`order ${orderId} lookup failed: ${error.message}`);
  const ok = !!data && data.stripe_account_id === stripeAccount;
  if (!ok) {
    logger.warn('Payment event for an order not charged in this account — ignored', { orderId, stripeAccount });
    captureError(new Error('Stripe event account does not match the order'), { orderId, stripeAccount });
  }
  return ok;
}

async function updateOrderPayment(orderId: string, status: 'paid' | 'failed', stripeAccount: string, paymentIntent?: string) {
  const adminDb = createAdminClient();
  const now = new Date().toISOString();
  let q = adminDb
    .from('orders')
    .update({
      payment_status: status,
      // Hora del cobro: el aviso del panel solo suena por pagos recién entrados.
      // paid_at = cuándo entró al local (Counter y seguimiento cuentan desde ahí).
      ...(status === 'paid' ? { updated_at: now, paid_at: now } : {}),
      ...(paymentIntent ? { payment_intent_id: paymentIntent } : {}),
    })
    .eq('id', orderId)
    .neq('payment_status', status);
  // Un evento tardío (session.expired, un intento fallido previo reintentado)
  // no puede pasar a 'failed' un pedido que ya se cobró.
  if (status === 'failed') q = q.neq('payment_status', 'paid');
  // Ni un reintento tardío de Stripe puede volver a 'paid' un pedido ya
  // reembolsado (Fase C): mandaría "pago confirmado" de un pedido cancelado.
  q = q.neq('payment_status', 'refunded');
  const { data, error } = await q.select('id, status, cancellation_reason').maybeSingle();

  if (error) {
    // Se relanza: el POST libera el evento y responde 500 para que Stripe
    // reintente. Antes se respondía 200 con el evento ya reclamado → el pedido
    // cobrado quedaba invisible y monitor-orders lo cancelaba a las 25 h.
    throw new Error(`Failed to update order ${orderId} payment status to ${status}: ${error.message}`);
  }

  // El seguimiento del cliente pasa de "pagando" al pedido al instante (antes, el sondeo).
  if (data) await broadcastOrderUpdate(orderId, String(data.status ?? ''));

  if (!data) {
    logger.info('Order already in target payment status, skipping notifications', { orderId, status });
    if (status === 'paid' && paymentIntent) await refundIfDuplicatePayment(orderId, paymentIntent, stripeAccount);
    return;
  }

  // Pago que llega para un pedido ya cancelado (sesión vieja pagada tarde,
  // reintento de Stripe): sin "pago confirmado" ni "nuevo pedido" en el panel,
  // y la plata vuelve sola.
  if (status === 'paid' && data.status === 'cancelled') {
    if (paymentIntent && data.cancellation_reason !== NOT_ACCEPTED_REASON) {
      await refundPaymentForCancelledOrder(orderId, paymentIntent, stripeAccount);
    }
    return;
  }

  // Send payment confirmed notifications (non-blocking)
  if (status === 'paid') {
    afterResponse(() => sendPaymentConfirmedNotifications(orderId).catch((err) => {
      logger.error('sendPaymentConfirmedNotifications failed', { orderId, error: err?.message });
    }));
  }
}

/**
 * Cobro doble: el pedido ya estaba pagado con OTRO PaymentIntent (dos pestañas
 * de pago, Apple Pay y luego tarjeta, etc.). El segundo cobro se devuelve
 * completo y solo. Mismo PaymentIntent = el mismo pago avisado por dos eventos
 * (session.completed + payment_intent.succeeded) → no se toca.
 */
async function refundIfDuplicatePayment(orderId: string, paymentIntentId: string, stripeAccount: string) {
  const { data: ord } = await createAdminClient()
    .from('orders')
    .select('payment_status, payment_intent_id, status, cancellation_reason')
    .eq('id', orderId)
    .maybeSingle();
  const kept = (ord as { payment_status?: string; payment_intent_id?: string | null; status?: string; cancellation_reason?: string | null } | null);
  // Mismo pago, pedido cancelado y todavía cobrado: un intento anterior de
  // devolverlo falló (el evento se reintenta) → se vuelve a intentar.
  if (
    kept?.payment_intent_id === paymentIntentId
    && kept.status === 'cancelled'
    && kept.payment_status === 'paid'
    && kept.cancellation_reason !== NOT_ACCEPTED_REASON
  ) {
    await refundPaymentForCancelledOrder(orderId, paymentIntentId, stripeAccount);
    return;
  }
  // 'refunded' también: el pedido ya se canceló y devolvió (Fase C), así que un
  // segundo cobro con otro PaymentIntent no tiene pedido que lo respalde.
  if (!kept || !['paid', 'refunded'].includes(kept.payment_status ?? '') || !kept.payment_intent_id || kept.payment_intent_id === paymentIntentId) return;
  try {
    const refund = await refundStripePayment(paymentIntentId, stripeAccount, {
      reason: 'duplicate',
      idempotencyKey: refundRetryKey('dup-refund', paymentIntentId),
      metadata: { order_id: orderId, kept_payment_intent: kept.payment_intent_id },
    });
    logger.warn('Duplicate payment refunded', { orderId, refunded: paymentIntentId, kept: kept.payment_intent_id, refundId: refund.id });
  } catch (err) {
    if (isAlreadyRefundedError(err)) return;
    // Se relanza: el POST libera el evento y responde 500, y Stripe reintenta
    // (hasta ~3 días). Antes se tragaba y el cliente quedaba cobrado dos veces.
    logger.error('Duplicate payment refund failed', { orderId, paymentIntentId, error: err instanceof Error ? err.message : String(err) });
    captureError(err, { orderId, paymentIntentId, context: 'duplicate-payment-refund' });
    throw err;
  }
}

/**
 * El pedido ya estaba cancelado cuando llegó el cobro: se devuelve completo.
 * Los cancelados por "nadie aceptó" (not_accepted) no pasan por acá: esos los
 * reembolsa y reintenta el cron order-timeouts, y así no compiten dos caminos.
 * Si Stripe rechaza, se relanza → 500 → Stripe reintenta el evento y se vuelve
 * a intentar (refundIfDuplicatePayment detecta el caso en el reintento).
 */
async function refundPaymentForCancelledOrder(orderId: string, paymentIntentId: string, stripeAccount: string) {
  if (!isStripePaymentIntent(paymentIntentId)) return;
  // El banco ya rechazó un reembolso de este pago: reintentar a la misma
  // tarjeta falla igual. Lo resuelve una persona (refund.failed avisó).
  if (await hasFailedRefund(paymentIntentId, stripeAccount)) {
    logger.warn('Cancelled order still charged — refund already failed once, needs a human', { orderId, paymentIntentId });
    return;
  }
  try {
    await refundStripePayment(paymentIntentId, stripeAccount, {
      reason: 'requested_by_customer',
      idempotencyKey: refundRetryKey('cancelled-order-refund', paymentIntentId),
      metadata: { order_id: orderId, reason: 'paid_after_cancel' },
    });
  } catch (err) {
    if (!isAlreadyRefundedError(err)) throw err;
  }
  const { data: marked, error } = await createAdminClient()
    .from('orders')
    .update({ payment_status: 'refunded', updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .eq('payment_status', 'paid')
    .select('id, order_number, restaurant_id, total, restaurants(currency)');
  if (error) throw new Error(`refund ok but order ${orderId} not marked refunded: ${error.message}`);

  logger.warn('Payment for a cancelled order refunded automatically', { orderId, paymentIntentId });
  captureError(new Error('Payment arrived for a cancelled order — refunded automatically'), { orderId, paymentIntentId });

  // Una sola vez (solo quien pasó el pedido a 'refunded'): con el pago dentro
  // de la tienda, una hoja de pago abierta puede cobrar un pedido que ya se
  // canceló. Los recibos de Stripe están apagados: si MENIUS no avisa, nadie
  // le explica al cliente el cobro y la devolución, ni al dueño qué pasó.
  const row = (marked ?? [])[0] as PaidAfterCancelRow | undefined;
  if (row) afterResponse(() => notifyPaidAfterCancel(row));
}

type PaidAfterCancelRow = {
  id: string; order_number: string | null; restaurant_id: string; total: number | null;
  restaurants?: { currency?: string | null } | { currency?: string | null }[] | null;
};

async function notifyPaidAfterCancel(order: PaidAfterCancelRow) {
  const amount = Number(order.total ?? 0);
  const rel = Array.isArray(order.restaurants) ? order.restaurants[0] : order.restaurants;
  const money = moneyOf(amount, rel?.currency);
  let customer: 'sent' | 'noEmail' | 'off' | 'failed' = 'failed';
  try {
    const { loadCustomerEmailOrder, sendCustomerEmail } = await import('@/lib/notifications/customer-email-data');
    const { buildRefundEmail } = await import('@/lib/notifications/customer-email');
    const data = await loadCustomerEmailOrder(order.id);
    if (data && !data.customerEmail) customer = 'noEmail';
    else if (data && !data.notificationsOn) customer = 'off';
    if (data?.customerEmail && data.notificationsOn) {
      const ok = await sendCustomerEmail(data, buildRefundEmail(data.ctx, { amount, full: true }));
      customer = ok ? 'sent' : 'failed';
      const { error } = await createAdminClient().from('order_notification_log').insert({
        order_id: order.id, restaurant_id: order.restaurant_id, event: 'email_refund', channel: 'email', success: ok,
      });
      if (error) logger.warn('notification log insert failed', { orderId: order.id, error: error.message });
    }
  } catch (err) {
    logger.error('paid-after-cancel email to customer failed', { orderId: order.id, error: err instanceof Error ? err.message : String(err) });
  }
  const n = String(order.order_number ?? '').split('-').pop() ?? order.order_number;
  await emailRestaurantOwner(order.id, (en) => {
    return {
      subject: en ? `Payment refunded automatically — order #${n}` : `Pago devuelto automáticamente — pedido #${n}`,
      title: en ? 'A payment arrived for a cancelled order' : 'Llegó un pago de un pedido cancelado',
      intro: en
        ? `Order #${n} had already been cancelled when the customer paid. MENIUS returned the full amount to the customer${{ sent: ' and emailed them', noEmail: ' (they left no email, so MENIUS could not notify them)', off: ' (customer emails are off in your settings, so they were not notified)', failed: ' (the email to the customer could not be sent)' }[customer]}. Nothing to do on your side. Stripe doesn't return its processing fee on refunds.`
        : `El pedido #${n} ya estaba cancelado cuando el cliente pagó. MENIUS le devolvió el total${{ sent: ' y le avisó por email', noEmail: ' (no dejó email, así que MENIUS no pudo avisarle)', off: ' (los emails al cliente están apagados en tu configuración, así que no se le avisó)', failed: ' (no se pudo enviar el email al cliente)' }[customer]}. No tienes que hacer nada. Stripe no devuelve su comisión al reembolsar.`,
      rows: [
        [en ? 'Order' : 'Pedido', `#${n}`],
        [en ? 'Refunded' : 'Devuelto', money],
      ],
    };
  });
}

/**
 * charge.refunded: total o parcial, hecho por MENIUS o por el dueño desde su
 * panel de Stripe. Stripe manda el acumulado (amount_refunded): se guarda en
 * orders.refunded_amount para que el Counter muestre "Reembolsado $X". Si el
 * último reembolso NO lo hizo MENIUS (sin metadata source=menius), MENIUS es el
 * único que puede avisar: los recibos de Stripe están apagados. Antes el pedido
 * pasaba a 'refunded' solo si era total, refunded_amount quedaba en 0 y nadie
 * se enteraba (prueba 7, #004, 2026-12-16).
 */
/** "$8.49" con la moneda del cobro (USD si no viene). */
function moneyOf(amount: number, currency?: string | null): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: (currency || 'usd').toUpperCase() }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${(currency ?? '').toUpperCase()}`.trim();
  }
}

async function handleChargeRefunded(
  adminDb: ReturnType<typeof createAdminClient>,
  p: { chargeId: string; paymentIntentId: string; account: string; refundedCents: number; full: boolean; currency?: string | null },
) {
  const { data: order, error: readErr } = await adminDb
    .from('orders')
    .select('id, order_number, restaurant_id, status, payment_status, refunded_amount')
    .eq('payment_intent_id', p.paymentIntentId)
    .eq('stripe_account_id', p.account)
    .maybeSingle();
  if (readErr) throw new Error(`charge.refunded: order read failed: ${readErr.message}`);
  if (!order) {
    logger.info('charge.refunded for a payment with no order', { chargeId: p.chargeId, account: p.account });
    return;
  }

  // Se lista ANTES de tocar el pedido: si Stripe falla, el error libera el
  // evento y Stripe lo reintenta (antes el aviso se perdía para siempre).
  const list = await getStripe().refunds.list({ charge: p.chargeId, limit: 100 }, { stripeAccount: p.account });
  const live = list.data
    .filter((r) => r.status === 'succeeded' || r.status === 'pending')
    // Mismo segundo: el id desempata (orden estable entre reintentos).
    .sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const isMenius = (r: { metadata?: Record<string, string> | null }) => r.metadata?.[REFUND_SOURCE_KEY] === REFUND_SOURCE_MENIUS;
  // amount_refunded es acumulado: el reembolso de ESTE evento es el que lleva
  // la suma (del más viejo al más nuevo) hasta ese número. Así dos parciales
  // seguidos se avisan una vez cada uno, aunque los eventos lleguen tarde.
  let sum = 0;
  let mine: (typeof live)[number] | null = null;
  for (const r of live) {
    sum += r.amount;
    if (sum > p.refundedCents) break;
    mine = r;
  }

  // refunded_amount = todo lo devuelto a la tarjeta = amount_refunded de
  // Stripe, venga de donde venga (Counter, "No hay", cron, panel de Stripe).
  // Solo sube: "No hay" suma con su RPC y, si este evento le ganó, la ruta de
  // "No hay" lo vuelve a dejar igual a Stripe al terminar.
  const prevCents = Math.round(Number(order.refunded_amount ?? 0) * 100);
  const update: Record<string, unknown> = {};
  if (p.refundedCents > prevCents) update.refunded_amount = p.refundedCents / 100;
  if (p.full && order.payment_status === 'paid') update.payment_status = 'refunded';
  if (Object.keys(update).length) {
    update.updated_at = new Date().toISOString();
    const { error: upErr } = await adminDb.from('orders').update(update).eq('id', order.id);
    if (upErr) throw new Error(`charge.refunded: order update failed: ${upErr.message}`);
  }

  // El aviso no depende de si hubo update (un evento reintentado tarde ya
  // encuentra el monto anotado); el claim del evento evita mandarlo dos veces.
  // Los de MENIUS ya avisaron por su cuenta; un pedido cancelado ya recibió
  // el aviso de cancelado/reembolso.
  const external = mine && !isMenius(mine) ? { amount: mine.amount } : null;
  if (!external || order.status === 'cancelled') return;

  const amount = external.amount / 100;
  const fullNow = p.full;
  afterResponse(async () => {
    // sent | noEmail | off | failed: el texto al dueño dice lo que pasó de verdad.
    let customer: 'sent' | 'noEmail' | 'off' | 'failed' = 'failed';
    try {
      const { loadCustomerEmailOrder, sendCustomerEmail } = await import('@/lib/notifications/customer-email-data');
      const { buildRefundEmail } = await import('@/lib/notifications/customer-email');
      const data = await loadCustomerEmailOrder(order.id);
      if (data && !data.customerEmail) customer = 'noEmail';
      else if (data && !data.notificationsOn) customer = 'off';
      if (data?.customerEmail && data.notificationsOn) {
        const ok = await sendCustomerEmail(data, buildRefundEmail(data.ctx, { amount, full: fullNow }));
        customer = ok ? 'sent' : 'failed';
        const { error } = await createAdminClient().from('order_notification_log').insert({
          order_id: order.id, restaurant_id: order.restaurant_id, event: 'email_refund', channel: 'email', success: ok,
        });
        if (error) logger.warn('notification log insert failed', { orderId: order.id, error: error.message });
      }
    } catch (err) {
      logger.error('refund email to customer failed', { orderId: order.id, error: err instanceof Error ? err.message : String(err) });
    }
    const n = String(order.order_number ?? '').split('-').pop() ?? order.order_number;
    const money = moneyOf(amount, p.currency);
    await emailRestaurantOwner(order.id, (en) => ({
      subject: en ? `Refund of ${money} made in Stripe — order #${n}` : `Reembolso de ${money} hecho en Stripe — pedido #${n}`,
      title: en ? 'A refund was made from your Stripe dashboard' : 'Se hizo un reembolso desde tu panel de Stripe',
      intro: en
        ? `MENIUS updated the order${{ sent: ' and emailed the customer', noEmail: ' (the customer left no email, so MENIUS could not notify them)', off: ' (customer emails are turned off in your settings, so the customer was not notified)', failed: ' (the email to the customer could not be sent)' }[customer]}. Stripe doesn't return its processing fee on refunds.`
        : `MENIUS actualizó el pedido${{ sent: ' y le avisó al cliente por email', noEmail: ' (el cliente no dejó email, así que MENIUS no pudo avisarle)', off: ' (los emails al cliente están apagados en tu configuración, así que no se le avisó)', failed: ' (no se pudo enviar el email al cliente)' }[customer]}. Stripe no devuelve su comisión al reembolsar.`,
      rows: [
        [en ? 'Order' : 'Pedido', `#${n}`],
        [en ? 'Refunded' : 'Reembolsado', money],
        [en ? 'Type' : 'Tipo', fullNow ? (en ? 'Full refund' : 'Reembolso total') : (en ? 'Partial refund' : 'Reembolso parcial')],
      ],
    }));
  });
}

export async function POST(request: NextRequest) {
  try {
    const stripe = getStripe();
    const webhookSecret = getPaymentsWebhookSecret();

    const body = await request.text();
    const signature = request.headers.get('stripe-signature');

    if (!signature) {
      return NextResponse.json({ error: 'Missing signature' }, { status: 400 });
    }

    let event;
    try {
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
    } catch {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
    }

    // ── Idempotency guard: claim the event BEFORE processing ──
    const adminDb = createAdminClient();
    const { error: claimErr } = await adminDb
      .from('processed_webhook_events')
      .insert({ event_id: event.id, event_type: event.type, processed_at: new Date().toISOString() });

    if (claimErr) {
      if ((claimErr as any).code === '23505') {
        logger.info('Duplicate payments webhook — skipping', { eventId: event.id });
        return NextResponse.json({ received: true });
      }
      logger.error('Failed to claim webhook event', { eventId: event.id, error: claimErr.message });
      return NextResponse.json({ error: 'claim failed' }, { status: 500 });
    }

    const session = event.data.object as any;
    const orderId: string | undefined = session.metadata?.order_id;
    // Sin cuenta conectada no es un pago de un restaurante (los de la
    // suscripción de MENIUS van a /api/billing/webhook): no hay nada que hacer.
    const account = event.account;
    if (!account) {
      logger.info('Payments event without a connected account — ignored', { type: event.type, eventId: event.id });
      return NextResponse.json({ received: true });
    }

    try {
      switch (event.type) {
        case 'checkout.session.completed': {
          if (orderId && session.payment_status === 'paid' && await orderChargedIn(orderId, account)) {
            // El monto cobrado tiene que cubrir el total del pedido. Si no, no se
            // marca pagado (el Counter lo mostraría como cobrado) y se avisa.
            const { data: ord } = await createAdminClient()
              .from('orders')
              .select('total')
              .eq('id', orderId)
              .maybeSingle();
            const expectedCents = ord ? Math.round(Number(ord.total) * 100) : null;
            if (expectedCents != null && typeof session.amount_total === 'number' && session.amount_total + 1 < expectedCents) {
              logger.error('Checkout amount below order total — not marking paid', { orderId, amountTotal: session.amount_total, expectedCents });
              captureError(new Error('Stripe checkout amount below order total'), { orderId, amountTotal: session.amount_total, expectedCents });
              break;
            }
            // Antes de marcarlo pagado: el recibo sale de ahí y necesita el email.
            await fillMissingCustomerEmail(createAdminClient(), orderId, session.customer_details?.email);
            await updateOrderPayment(orderId, 'paid', account, idOf(session.payment_intent) ?? '');
          }
          break;
        }

        case 'checkout.session.async_payment_succeeded': {
          if (orderId && await orderChargedIn(orderId, account)) {
            await updateOrderPayment(orderId, 'paid', account, idOf(session.payment_intent) ?? '');
            logger.info('Async payment succeeded (OXXO/SPEI)', { orderId });
          }
          break;
        }

        case 'checkout.session.async_payment_failed': {
          if (orderId && await orderChargedIn(orderId, account)) {
            await updateOrderPayment(orderId, 'failed', account);
            logger.warn('Async payment failed (OXXO/SPEI)', { orderId });
          }
          break;
        }

        case 'checkout.session.expired': {
          if (orderId && await orderChargedIn(orderId, account)) {
            await updateOrderPayment(orderId, 'failed', account);
            // El cliente abandonó el pago: el pedido nunca se mostró en cocina
            // (isAwaitingOnlinePayment) y ya no se puede pagar con esta sesión.
            // Se cancela para que no quede 'pending' colgado para siempre.
            const { error: cancelErr } = await createAdminClient()
              .from('orders')
              .update({ status: 'cancelled' })
              .eq('id', orderId)
              .eq('status', 'pending')
              .neq('payment_status', 'paid');
            if (cancelErr) logger.warn('Could not cancel expired unpaid order', { orderId, error: cancelErr.message });
            else await broadcastOrderUpdate(orderId, 'cancelled');
            logger.info('Checkout session expired', { orderId });
          }
          break;
        }

        case 'payment_intent.succeeded': {
          if (orderId && await orderChargedIn(orderId, account)) {
            // Misma guarda de monto que checkout.session.completed (W2).
            const { data: ord } = await createAdminClient()
              .from('orders')
              .select('total, customer_email')
              .eq('id', orderId)
              .maybeSingle();
            // Con Stripe Checkout este evento puede llegar ANTES que
            // checkout.session.completed: el recibo saldría sin email. El email
            // que el cliente dio en Checkout queda en el cobro.
            if (ord && !ord.customer_email && session.latest_charge) {
              try {
                const ch = typeof session.latest_charge === 'string'
                  ? await getStripe().charges.retrieve(session.latest_charge, {}, { stripeAccount: account })
                  : session.latest_charge;
                await fillMissingCustomerEmail(createAdminClient(), orderId, ch?.billing_details?.email ?? session.receipt_email);
              } catch (err) {
                logger.warn('payment_intent.succeeded: could not read payer email', { orderId, error: err instanceof Error ? err.message : String(err) });
              }
            }
            const expectedCents = ord ? Math.round(Number(ord.total) * 100) : null;
            if (expectedCents != null && typeof session.amount_received === 'number' && session.amount_received + 1 < expectedCents) {
              logger.error('PaymentIntent amount below order total — not marking paid', { orderId, amountReceived: session.amount_received, expectedCents });
              captureError(new Error('Stripe PaymentIntent amount below order total'), { orderId, amountReceived: session.amount_received, expectedCents });
              break;
            }
            await updateOrderPayment(orderId, 'paid', account, session.id ?? '');
            logger.info('PaymentIntent succeeded', { orderId });
          }
          break;
        }

        case 'payment_intent.payment_failed': {
          if (orderId && await orderChargedIn(orderId, account)) {
            await updateOrderPayment(orderId, 'failed', account, session.id ?? '');
            logger.warn('PaymentIntent failed', { orderId });
          }
          break;
        }

        case 'charge.refunded': {
          // Cada reembolso de este cobro (de MENIUS o hecho por el dueño en su
          // panel de Stripe). Ver handleChargeRefunded.
          const charge = event.data.object as unknown as {
            id: string; refunded?: boolean; amount_refunded?: number; currency?: string | null;
            payment_intent?: string | { id: string } | null;
          };
          const chargePi = idOf(charge.payment_intent);
          if (!chargePi) {
            logger.info('Unlinked refund — order unchanged', { chargeId: charge.id, account });
            break;
          }
          await handleChargeRefunded(adminDb, {
            chargeId: charge.id,
            paymentIntentId: chargePi,
            account,
            refundedCents: Number(charge.amount_refunded) || 0,
            full: !!charge.refunded,
            currency: charge.currency,
          });
          break;
        }

        case 'refund.failed': {
          // Un reembolso aceptado por Stripe que después falla (cuenta del
          // cliente cerrada, etc.): el pedido figuraba 'refunded' y el cliente
          // sigue cobrado. Vuelve a 'paid' (es la verdad) y se avisa al dueño:
          // la plata volvió a su cuenta de Stripe y él tiene que devolverla por
          // otro medio. No se reintenta solo: a la misma tarjeta fallaría igual.
          const refund = event.data.object as unknown as { id: string; amount?: number; currency?: string; payment_intent?: string | { id: string } | null; metadata?: Record<string, string> | null; failure_reason?: string | null };
          const refundPi = idOf(refund.payment_intent);
          const failedOrder = await findOrderForAlert(
            refund.metadata?.order_id
              ? { orderId: refund.metadata.order_id, stripeAccount: account }
              : { paymentIntentId: refundPi, stripeAccount: account },
          );
          // Lo devuelto se relee de Stripe con el cobro DEL PEDIDO (Stripe ya
          // bajó amount_refunded): restar refund.amount fallaba si el reembolso
          // era de otro cobro (pago duplicado). Sin Stripe, se resta.
          // Uno parcial de "No hay" no reabre el pago: el pedido nunca pasó a
          // 'refunded' (si después se canceló entero, reabrirlo sería mentira).
          const partialItemRefund = refund.metadata?.kind === 'item_unavailable';
          if (failedOrder) {
            const { data: cur } = await adminDb.from('orders').select('refunded_amount, payment_intent_id').eq('id', failedOrder.id).maybeSingle();
            const orderPi = (cur as { payment_intent_id?: string | null } | null)?.payment_intent_id ?? null;
            const synced = !!orderPi && orderPi.startsWith('pi_') && await syncRefundedFromStripe(adminDb, failedOrder.id, orderPi, account);
            const back = Math.max(0, Math.round((Number((cur as { refunded_amount?: number | null } | null)?.refunded_amount ?? 0) - (refund.amount ?? 0) / 100) * 100) / 100);
            if (!synced) await adminDb.from('orders').update({ refunded_amount: back, updated_at: new Date().toISOString() }).eq('id', failedOrder.id);
          }
          if (failedOrder && !partialItemRefund) {
            await adminDb
              .from('orders')
              .update({ payment_status: 'paid', updated_at: new Date().toISOString() })
              .eq('id', failedOrder.id)
              .eq('payment_status', 'refunded');
          }
          logger.warn('Stripe refund failed after being accepted', { refundId: refund.id, account, orderId: failedOrder?.id ?? null, reason: refund.failure_reason ?? null });
          if (failedOrder) {
            const n = failedOrder.order_number;
            const failedAmount = formatCents(refund.amount ?? 0, refund.currency);
            await emailRestaurantOwner(failedOrder.id, (en) => ({
              subject: en ? `A refund failed — order #${n}` : `Un reembolso falló — pedido #${n}`,
              title: en ? 'A refund failed: the customer still has the charge' : 'Un reembolso falló: el cliente sigue cobrado',
              intro: en
                ? `The customer's bank rejected the ${failedAmount} refund for order #${n} (closed or lost card, etc.). Stripe put the money back in your Stripe account. Return it to the customer another way (cash, transfer) and let them know.`
                : `El banco del cliente rechazó la devolución de ${failedAmount} del pedido #${n} (tarjeta cerrada, perdida, etc.). Stripe devolvió la plata a tu cuenta de Stripe. Devuélvesela al cliente por otro medio (efectivo, transferencia) y avísale.`,
              rows: [
                [en ? 'Order' : 'Pedido', `#${n}`],
                [en ? 'Customer' : 'Cliente', failedOrder.customer_name ?? '—'],
                [en ? 'Phone' : 'Teléfono', failedOrder.customer_phone ?? '—'],
                [en ? 'Amount' : 'Monto', failedAmount],
              ],
            }));
          }
          break;
        }

        case 'charge.dispute.created': {
          // Evidencia precargada en la cuenta del restaurante + aviso al dueño.
          await handleDisputeCreated(stripe, event.data.object as unknown as DisputeLike, account);
          break;
        }

        case 'charge.dispute.closed': {
          await handleDisputeClosed(stripe, event.data.object as unknown as DisputeLike, account);
          break;
        }

        case 'radar.early_fraud_warning.created': {
          await handleEarlyFraudWarning(stripe, event.data.object as unknown as Parameters<typeof handleEarlyFraudWarning>[1], account);
          break;
        }

        default:
          logger.info('Unhandled event type', { type: event.type });
      }
    } catch (procErr) {
      // Release the claim so Stripe can retry this event
      await adminDb.from('processed_webhook_events').delete().eq('event_id', event.id);
      throw procErr;
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    logger.error('Webhook processing error', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/payments/webhook' });
    return NextResponse.json({ error: 'Webhook error' }, { status: 500 });
  }
}
