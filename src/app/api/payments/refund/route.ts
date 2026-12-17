export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { refundStripePayment, paymentBelongsToOrder } from '@/lib/payments/stripe-refund';
import { authorizeRefund, recordRefund, notifyOwnerOfTabletRefund } from '@/lib/payments/refund-guard';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { broadcastOrderUpdate } from '@/lib/realtime/broadcast-order';
import type { RefundErrorCode } from '@/lib/payments/payment-errors';

const logger = createLogger('payments:refund');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    // Dueño o tablet con el PIN del dueño (lib/payments/refund-guard.ts).
    const auth = await authorizeRefund(body?.pin, '/api/payments/refund');
    if (!auth.ok) return auth.response;
    const tenant = { restaurantId: auth.restaurantId };

    const { order_id, reason } = body;
    // Motivo (código de lib/orders/refund-reasons.ts o lo escrito en "Otro"): se
    // guarda como en una cancelación normal y el correo lo traduce para el cliente.
    const cancellationReason = typeof body.cancellation_reason === 'string'
      ? body.cancellation_reason.trim().slice(0, 300) || null
      : null;

    if (!order_id || typeof order_id !== 'string' || !UUID_RE.test(order_id)) {
      return NextResponse.json({ error: 'order_id inválido', code: 'invalid_request' satisfies RefundErrorCode }, { status: 400 });
    }

    const ALLOWED_REASONS = ['duplicate', 'fraudulent', 'requested_by_customer'];
    const refundReason: string = ALLOWED_REASONS.includes(reason) ? reason : 'requested_by_customer';

    const adminDb = createAdminClient();

    // Fetch order — verify it belongs to this tenant's restaurant
    const { data: order, error: orderErr } = await adminDb
      .from('orders')
      .select('id, order_number, total, refunded_amount, payment_status, payment_intent_id, stripe_account_id, status, promo_code, restaurant_id, customer_name, customer_email, customer_phone, order_type, delivery_address, driver_tracking_token')
      .eq('id', order_id)
      .eq('restaurant_id', tenant.restaurantId)
      .maybeSingle();

    if (orderErr || !order) {
      return NextResponse.json({ error: 'Orden no encontrada', code: 'order_not_found' satisfies RefundErrorCode }, { status: 404 });
    }

    if (order.payment_status !== 'paid') {
      return NextResponse.json({ error: 'Esta orden no tiene un pago confirmado.', code: 'not_paid' satisfies RefundErrorCode }, { status: 409 });
    }

    if (order.status === 'cancelled') {
      return NextResponse.json({ error: 'Esta orden ya fue cancelada.', code: 'already_cancelled' satisfies RefundErrorCode }, { status: 409 });
    }

    // Wompi y Mercado Pago no tienen reembolso automático aquí (no guardamos su
    // llave privada): se cancela y el restaurante devuelve el pago desde su
    // panel. Antes la ruta respondía "no tiene Stripe" y el pedido pagado
    // quedaba trabado: no se podía cancelar de ninguna forma.
    const txId = String(order.payment_intent_id ?? '');
    if (!txId.startsWith('pi_')) {
      const provider = /^\d+$/.test(txId) ? 'Mercado Pago' : 'Wompi';
      const { error: cancelErr } = await adminDb
        .from('orders')
        .update({
          status: 'cancelled',
          updated_at: new Date().toISOString(),
          ...(cancellationReason ? { cancellation_reason: cancellationReason } : {}),
        })
        .eq('id', order.id)
        .neq('status', 'cancelled');
      if (cancelErr) {
        logger.error('Manual-refund cancel failed', { orderId: order.id, error: cancelErr.message });
        return NextResponse.json({ error: 'No se pudo cancelar la orden.', code: 'cancel_failed' satisfies RefundErrorCode }, { status: 500 });
      }
      await afterCancel(adminDb, order, cancellationReason);
      logger.info('Order cancelled — manual refund pending', { orderId: order.id, provider });
      return NextResponse.json({
        success: true,
        manual_refund: { provider, transaction_id: txId || null, amount: Number(order.total) },
      });
    }

    // Direct charge: el cobro vive en la cuenta Stripe del restaurante (la que
    // quedó guardada en el pedido) y el reembolso sale de ahí. Sin chequear
    // stripe_onboarding_complete: un pedido ya cobrado siempre se puede devolver.
    const stripeAccount = (order as { stripe_account_id?: string | null }).stripe_account_id;
    if (!stripeAccount) {
      logger.error('Paid Stripe order without stripe_account_id', { orderId: order.id });
      return NextResponse.json({ error: 'No se encontró la cuenta de Stripe de este pago. Devuélvelo desde tu panel de Stripe.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 502 });
    }

    let refund: Awaited<ReturnType<typeof refundStripePayment>>;
    try {
      // La fila del pedido no alcanza como prueba: confirmar en Stripe que ese
      // cobro es de este pedido antes de devolver plata.
      if (!(await paymentBelongsToOrder(order.payment_intent_id, stripeAccount, order.id))) {
        logger.error('Refund blocked: payment does not belong to order', { orderId: order.id, stripeAccount });
        captureError(new Error('Refund blocked: PI metadata.order_id mismatch'), { route: '/api/payments/refund', orderId: order.id });
        return NextResponse.json({ error: 'Este pago no corresponde a la orden. Devuélvelo desde tu panel de Stripe.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 409 });
      }
      refund = await refundStripePayment(order.payment_intent_id, stripeAccount, {
        reason: refundReason as 'duplicate' | 'fraudulent' | 'requested_by_customer',
        // El webhook refund.failed ubica el pedido por esto para reabrir el cobro.
        metadata: { order_id: order.id },
      });
    } catch (stripeErr: unknown) {
      logger.error('Stripe refund rejected', {
        orderId: order.id,
        error: stripeErr instanceof Error ? stripeErr.message : String(stripeErr),
      });
      captureError(stripeErr, { route: '/api/payments/refund', orderId: order.id });
      return NextResponse.json(
        { error: 'Stripe rechazó el reembolso. Si el saldo de tu cuenta de Stripe no alcanza para cubrirlo, espera a recibir nuevos pagos o contacta soporte.', code: 'stripe_rejected' satisfies RefundErrorCode },
        { status: 502 },
      );
    }

    if (refund.status === 'failed') {
      logger.error('Stripe refund failed', { orderId: order.id, refundId: refund.id });
      return NextResponse.json({ error: 'El reembolso falló en Stripe. Intenta manualmente desde el dashboard.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 502 });
    }

    // Mark order as refunded
    const { error: updateErr } = await adminDb
      .from('orders')
      .update({
        payment_status: 'refunded',
        status: 'cancelled',
        // Todo lo devuelto a la tarjeta (lo de "No hay" + este reembolso).
        refunded_amount: Math.round(Number((order as { refunded_amount?: number | string | null }).refunded_amount ?? 0) * 100 + (refund.amount ?? 0)) / 100,
        updated_at: new Date().toISOString(),
        ...(cancellationReason ? { cancellation_reason: cancellationReason } : {}),
      })
      .eq('id', order.id);

    if (updateErr) {
      // Refund went through on Stripe but DB update failed — log with urgency
      logger.error('Refund issued but DB update failed — MANUAL INTERVENTION REQUIRED', {
        orderId: order.id,
        refundId: refund.id,
        error: updateErr.message,
      });
      captureError(new Error('Refund DB sync failure'), { orderId: order.id, refundId: refund.id });
      return NextResponse.json({ error: 'Reembolso procesado en Stripe pero no se pudo actualizar la orden. Contacta soporte.', code: 'refund_not_saved' satisfies RefundErrorCode }, { status: 500 });
    }

    await afterCancel(adminDb, order, cancellationReason);

    const refundedNow = (refund.amount ?? 0) / 100;
    if (refundedNow > 0) {
      await recordRefund({
        restaurantId: order.restaurant_id, orderId: order.id, kind: 'cancel', amount: refundedNow,
        reason: cancellationReason ?? 'other', via: auth.via, stripeRefundId: refund.id,
      });
      if (auth.via === 'tablet') {
        await notifyOwnerOfTabletRefund({
          restaurantId: order.restaurant_id, orderNumber: order.order_number, customerName: order.customer_name ?? null,
          amount: refundedNow, cancelled: true, reason: cancellationReason ?? 'other',
        });
      }
    }

    logger.info('Order refunded', { orderId: order.id, orderNumber: order.order_number, refundId: refund.id });

    return NextResponse.json({
      success: true,
      refund_id: refund.id,
      status: refund.status,
      amount: refundedNow || Number(order.total),
    });
  } catch (err: unknown) {
    captureError(err, { route: '/api/payments/refund' });
    logger.error('Refund error', { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'Error interno al procesar el reembolso.', code: 'internal_error' satisfies RefundErrorCode }, { status: 500 });
  }
}

type RefundableOrder = {
  id: string; order_number: string; status: string; restaurant_id: string;
  promo_code?: string | null; driver_tracking_token?: string | null;
  customer_name?: string | null; customer_email?: string | null; customer_phone?: string | null;
  order_type?: string | null; delivery_address?: string | null;
};

/** Lo mismo que una cancelación normal: promo, tiempo real, historial y aviso al cliente. */
async function afterCancel(adminDb: ReturnType<typeof createAdminClient>, order: RefundableOrder, cancellationReason: string | null) {
  // Release the promo usage this order consumed so a cancelled order doesn't
  // permanently eat into the campaign's budget. Fire-and-forget: the refund
  // already succeeded; a failed decrement must not fail the request.
  if (order.promo_code) {
    adminDb
      .rpc('decrement_promo_usage', { p_code: order.promo_code, p_restaurant_id: order.restaurant_id })
      .then(({ error: decErr }) => {
        if (decErr) logger.warn('promo decrement failed on refund', { orderId: order.id, error: decErr.message });
      });
  }

  // Igual que una cancelación normal (updateOrderStatus): la página de
  // seguimiento se entera al instante, queda el historial y el cliente recibe
  // el aviso. Antes el cliente que había pagado no se enteraba de nada.
  void broadcastOrderUpdate(order.id, 'cancelled');
  // Igual que updateOrderStatus: sin caché, el GPS del repartidor de un pedido
  // cancelado se rechaza en el próximo ping.
  const refundDriverToken = (order as { driver_tracking_token?: string | null }).driver_tracking_token;
  if (refundDriverToken) {
    const { evictTokenCache } = await import('@/lib/tracking/token-cache');
    evictTokenCache(refundDriverToken.slice(0, 16)).catch(() => {});
  }
  void adminDb
    .from('order_status_history')
    .insert({ order_id: order.id, from_status: order.status, to_status: 'cancelled', note: cancellationReason })
    .then(({ error: histErr }) => {
      if (histErr) logger.warn('status history insert failed on refund', { orderId: order.id, error: histErr.message });
    });
  try {
    const o = order as typeof order & {
      customer_name: string | null; customer_email: string | null; customer_phone: string | null;
      order_type: string | null; delivery_address: string | null;
    };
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
      deliveryAddress: o.delivery_address || undefined,
    });
  } catch (notifyErr) {
    // El reembolso ya se hizo: un aviso fallido no debe fallar la respuesta.
    logger.error('refund: customer notification failed', { orderId: order.id });
    captureError(notifyErr, { route: '/api/payments/refund', orderId: order.id, step: 'notify' });
  }
}
