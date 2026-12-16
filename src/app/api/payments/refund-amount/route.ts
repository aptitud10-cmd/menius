export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenant } from '@/lib/auth/get-tenant';
import { getStripe } from '@/lib/stripe';
import { refundStripePayment } from '@/lib/payments/stripe-refund';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { afterResponse } from '@/lib/server/after-response';
import type { RefundErrorCode } from '@/lib/payments/payment-errors';

const logger = createLogger('payments:refund-amount');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reembolso total o parcial SIN cancelar el pedido (Counter → "Reembolsar").
 * Es el caso de la queja después de la entrega: llegó frío, faltó algo. Antes
 * el Counter solo devolvía cancelando, y un pedido entregado no se podía tocar:
 * el dueño tenía que ir al panel de Stripe (prueba 7, #004, 2026-12-16).
 *
 * Lo que queda por devolver se lee del cobro en Stripe (amount − amount_refunded):
 * "No hay" baja el total del pedido y un reembolso desde Stripe no, así que la
 * fila no alcanza para saberlo.
 */
export async function POST(req: NextRequest) {
  try {
    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) return NextResponse.json({ error: 'No autenticado', code: 'unauthenticated' satisfies RefundErrorCode }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const orderId = body?.order_id;
    // all: lo que quede por devolver (lo calcula Stripe, no la tablet).
    const all = body?.all === true;
    let cents = all ? 0 : Math.round(Number(body?.amount) * 100);
    if (typeof orderId !== 'string' || !UUID_RE.test(orderId) || (!all && (!Number.isFinite(cents) || cents < 1))) {
      return NextResponse.json({ error: 'Datos inválidos', code: 'invalid_request' satisfies RefundErrorCode }, { status: 400 });
    }

    const adminDb = createAdminClient();
    const { data: order } = await adminDb
      .from('orders')
      .select('id, order_number, status, payment_status, payment_intent_id, stripe_account_id, restaurant_id')
      .eq('id', orderId)
      .eq('restaurant_id', tenant.restaurantId)
      .maybeSingle();
    if (!order) {
      return NextResponse.json({ error: 'Orden no encontrada', code: 'order_not_found' satisfies RefundErrorCode }, { status: 404 });
    }
    if (order.payment_status !== 'paid') {
      return NextResponse.json({ error: 'Esta orden no tiene un pago pendiente de devolver.', code: 'not_paid' satisfies RefundErrorCode }, { status: 409 });
    }
    if (order.status === 'cancelled') {
      return NextResponse.json({ error: 'Esta orden ya fue cancelada.', code: 'already_cancelled' satisfies RefundErrorCode }, { status: 409 });
    }
    const pi = String(order.payment_intent_id ?? '');
    const stripeAccount = order.stripe_account_id as string | null;
    // Wompi / Mercado Pago: sin llave privada no hay reembolso automático.
    if (!pi.startsWith('pi_') || !stripeAccount) {
      return NextResponse.json({ error: 'Este pago se devuelve desde el panel de tu pasarela de pagos.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 409 });
    }

    // El cobro en la cuenta del restaurante: confirma que es de este pedido
    // (metadata.order_id, como paymentBelongsToOrder) y cuánto queda.
    let chargedCents = 0;
    let refundedBefore = 0;
    try {
      const intent = await getStripe().paymentIntents.retrieve(pi, { expand: ['latest_charge'] }, { stripeAccount });
      if (intent.metadata?.order_id !== order.id) {
        captureError(new Error('Refund blocked: PI metadata.order_id mismatch'), { route: '/api/payments/refund-amount', orderId: order.id });
        return NextResponse.json({ error: 'Este pago no corresponde a la orden. Devuélvelo desde tu panel de Stripe.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 409 });
      }
      const charge = intent.latest_charge;
      if (!charge || typeof charge === 'string') throw new Error('PaymentIntent without an expanded charge');
      chargedCents = charge.amount;
      refundedBefore = charge.amount_refunded;
    } catch (err) {
      logger.error('Could not read the charge from Stripe', { orderId: order.id, error: err instanceof Error ? err.message : String(err) });
      return NextResponse.json({ error: 'No pudimos leer el pago en Stripe. Inténtalo de nuevo.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 502 });
    }
    const remaining = chargedCents - refundedBefore;
    if (all) cents = remaining;
    if (cents < 1 || cents > remaining) {
      return NextResponse.json({
        error: 'El monto es mayor que lo que queda por devolver.',
        code: 'invalid_request' satisfies RefundErrorCode,
        remaining: remaining / 100,
      }, { status: 409 });
    }

    try {
      const refund = await refundStripePayment(pi, stripeAccount, {
        reason: 'requested_by_customer',
        amount: cents,
        metadata: { order_id: order.id },
        // Doble toque = mismo reembolso. Cambia si ya se devolvió algo más.
        idempotencyKey: `refund-amount:${order.id}:${refundedBefore}:${cents}`,
      });
      if (refund.status === 'failed') throw new Error('refund failed');
    } catch (err) {
      logger.error('Stripe refund rejected', { orderId: order.id, error: err instanceof Error ? err.message : String(err) });
      captureError(err, { route: '/api/payments/refund-amount', orderId: order.id });
      return NextResponse.json(
        { error: 'Stripe rechazó el reembolso. Si el saldo de tu cuenta de Stripe no alcanza, espera a recibir nuevos pagos.', code: 'stripe_rejected' satisfies RefundErrorCode },
        { status: 502 },
      );
    }

    const refundedNow = refundedBefore + cents;
    const full = refundedNow >= chargedCents;
    const { error: upErr } = await adminDb
      .from('orders')
      .update({
        refunded_amount: refundedNow / 100,
        ...(full ? { payment_status: 'refunded' } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id);
    if (upErr) {
      // El webhook no lo corrige (los reembolsos de MENIUS se anotan acá):
      // queda en Sentry para arreglarlo a mano.
      logger.error('Refund issued but order not updated — MANUAL CHECK', { orderId: order.id, error: upErr.message });
      captureError(new Error('refund-amount DB sync failure'), { orderId: order.id });
    }

    afterResponse(async () => {
      const { loadCustomerEmailOrder, sendCustomerEmail } = await import('@/lib/notifications/customer-email-data');
      const { buildRefundEmail } = await import('@/lib/notifications/customer-email');
      const data = await loadCustomerEmailOrder(order.id);
      if (!data?.customerEmail || !data.notificationsOn) return;
      const ok = await sendCustomerEmail(data, buildRefundEmail(data.ctx, { amount: cents / 100, full }));
      await createAdminClient().from('order_notification_log').insert({
        order_id: order.id, restaurant_id: order.restaurant_id, event: 'email_refund', channel: 'email', success: ok,
      });
    });

    logger.info('Partial/full refund without cancel', { orderId: order.id, cents, full });
    return NextResponse.json({ success: true, refunded_amount: refundedNow / 100, full });
  } catch (err) {
    captureError(err, { route: '/api/payments/refund-amount' });
    logger.error('refund-amount error', { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'Error interno al procesar el reembolso.', code: 'internal_error' satisfies RefundErrorCode }, { status: 500 });
  }
}
