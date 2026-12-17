export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { refundStripePayment } from '@/lib/payments/stripe-refund';
import { readChargeRefund } from '@/lib/payments/sync-refunded';
import { authorizeRefund, recordRefund, notifyOwnerOfTabletRefund } from '@/lib/payments/refund-guard';
import { isRefundReasonCode, ITEM_REFUND_REASONS } from '@/lib/orders/refund-reasons';
import { quoteRemoval } from '@/lib/orders/item-unavailable';
import { broadcastOrderUpdate } from '@/lib/realtime/broadcast-order';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { afterResponse } from '@/lib/server/after-response';
import type { RefundErrorCode } from '@/lib/payments/payment-errors';

const logger = createLogger('payments:refund-amount');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ya se le dio al cliente: ahí sí se puede devolver todo sin cancelar. */
const CLOSED = ['delivered', 'completed', 'served'];

type PickedItem = { id: string; qty: number };

function parseItems(v: unknown): PickedItem[] | null {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 50) return null;
  const out: PickedItem[] = [];
  for (const x of v) {
    const id = (x as { id?: unknown })?.id;
    const qty = Number((x as { qty?: unknown })?.qty);
    if (typeof id !== 'string' || !UUID_RE.test(id) || !Number.isInteger(qty) || qty < 1 || qty > 999) return null;
    // El mismo plato dos veces en la lista se suma (si no, cada entrada pasaría el tope por separado).
    const same = out.find((p) => p.id === id);
    if (same) same.qty += qty; else out.push({ id, qty });
  }
  return out;
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/**
 * Devolver una parte (pedido en curso) o reembolsar un pedido ya entregado,
 * SIN cancelar (Counter → "Devolver una parte" / "Reembolsar").
 *
 * Reglas (reembolsos 2026-12-17):
 *  - Motivo obligatorio. Con "faltó un plato", "plato equivocado" o "mal
 *    preparado" se eligen los platos y el monto no puede pasar de lo que
 *    costaron (ni devolver dos veces el mismo plato). Monto libre solo con
 *    "llegó tarde", "se cobró de más", "no llegó" u "otro" (escrito).
 *  - Pedido en curso: nunca todo. Para devolver todo se cancela, así la cocina
 *    no lo sigue haciendo (prueba de Pedro, botella de agua, 2026-12-16).
 *  - Tablet o Counter con PIN (refund-guard), y queda anotado en order_refunds.
 *
 * Lo que queda por devolver se lee del cobro en Stripe (amount − amount_refunded):
 * "No hay" baja el total del pedido y un reembolso desde Stripe no, así que la
 * fila no alcanza para saberlo.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const auth = await authorizeRefund(body?.pin, '/api/payments/refund-amount');
    if (!auth.ok) return auth.response;

    const orderId = body?.order_id;
    // Un id por cada vez que se abre el modal: si la respuesta se pierde (wifi
    // de la tablet) y el dueño vuelve a tocar, Stripe devuelve el MISMO
    // reembolso en vez de hacer otro.
    const requestId = body?.request_id;
    // all: lo que quede por devolver (lo calcula Stripe, no la tablet). Solo pedidos entregados.
    const all = body?.all === true;
    const reason = body?.reason;
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) : '';
    const picked = parseItems(body?.items);
    let cents = all ? 0 : Math.round(Number(body?.amount) * 100);
    const byItems = isRefundReasonCode(reason) && ITEM_REFUND_REASONS.includes(reason);
    if (typeof orderId !== 'string' || !UUID_RE.test(orderId) || typeof requestId !== 'string' || !UUID_RE.test(requestId)
      || !isRefundReasonCode(reason) || picked === null
      || (reason === 'other' && !note)
      || (byItems && (picked.length === 0 || all))
      || (!all && !byItems && (!Number.isFinite(cents) || cents < 1))) {
      return NextResponse.json({ error: 'Datos inválidos', code: 'invalid_request' satisfies RefundErrorCode }, { status: 400 });
    }

    const adminDb = createAdminClient();
    const { data: order } = await adminDb
      .from('orders')
      .select('id, order_number, status, payment_status, payment_intent_id, stripe_account_id, restaurant_id, customer_name, total, tip_amount, delivery_fee, discount_amount, refunded_amount')
      .eq('id', orderId)
      .eq('restaurant_id', auth.restaurantId)
      .maybeSingle();
    if (!order) {
      return NextResponse.json({ error: 'Orden no encontrada', code: 'order_not_found' satisfies RefundErrorCode }, { status: 404 });
    }
    // Reintento del mismo intento (se perdió la respuesta): ya se hizo, se
    // contesta lo mismo sin tocar Stripe ni mandar otro correo.
    const { data: done } = await adminDb
      .from('order_refunds')
      .select('amount')
      .eq('order_id', order.id)
      .eq('request_id', requestId)
      .maybeSingle();
    if (done) {
      return NextResponse.json({
        success: true, replayed: true, refunded_now: Number(done.amount),
        refunded_amount: num(order.refunded_amount), full: order.payment_status === 'refunded',
      });
    }
    if (order.payment_status !== 'paid') {
      return NextResponse.json({ error: 'Esta orden no tiene un pago pendiente de devolver.', code: 'not_paid' satisfies RefundErrorCode }, { status: 409 });
    }
    if (order.status === 'cancelled') {
      return NextResponse.json({ error: 'Esta orden ya fue cancelada.', code: 'already_cancelled' satisfies RefundErrorCode }, { status: 409 });
    }
    const closed = CLOSED.includes(order.status as string);
    if (all && !closed) {
      return NextResponse.json({ error: 'Para devolver todo, cancela el pedido.', code: 'use_cancel' satisfies RefundErrorCode }, { status: 409 });
    }
    const pi = String(order.payment_intent_id ?? '');
    const stripeAccount = order.stripe_account_id as string | null;
    // Wompi / Mercado Pago: sin llave privada no hay reembolso automático.
    if (!pi.startsWith('pi_') || !stripeAccount) {
      return NextResponse.json({ error: 'Este pago se devuelve desde el panel de tu pasarela de pagos.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 409 });
    }

    // Platos elegidos: el monto sale de lo que el cliente pagó por ellos en ESTE
    // pedido (con la promo y el impuesto, la misma cuenta que "No hay"), menos lo
    // que ya se devolvió de cada uno. La pantalla no decide el precio.
    let pickedRows: { id: string; name: string; qty: number; amount: number }[] = [];
    let itemsKey = '';
    if (byItems) {
      const [itemsRes, pastRes, restRes] = await Promise.all([
        adminDb.from('order_items').select('id, qty, line_total, product_name').eq('order_id', order.id),
        adminDb.from('order_refunds').select('items').eq('order_id', order.id),
        adminDb.from('restaurants').select('tax_rate, tax_included').eq('id', order.restaurant_id as string).maybeSingle(),
      ]);
      // Sin poder leer lo ya devuelto no se sabe si el plato ya salió: no se devuelve.
      const readErr = itemsRes.error ?? pastRes.error ?? restRes.error;
      if (readErr) {
        logger.error('Item refund: read failed', { orderId: order.id, error: readErr.message });
        return NextResponse.json({ error: 'No pudimos leer el pedido. Inténtalo de nuevo.', code: 'internal_error' satisfies RefundErrorCode }, { status: 503 });
      }
      const rows = itemsRes.data ?? [];
      const prior = new Map<string, number>();
      for (const r of pastRes.data ?? []) {
        for (const it of (Array.isArray(r.items) ? r.items : []) as { id?: string; qty?: number }[]) {
          if (it?.id) prior.set(it.id, (prior.get(it.id) ?? 0) + (Number(it.qty) || 0));
        }
      }
      const byId = new Map(rows.map((r) => [r.id as string, r]));
      let removed = 0;
      const values: number[] = [];
      for (const p of picked) {
        const row = byId.get(p.id);
        const ordered = Number(row?.qty ?? 0);
        const left = ordered - (prior.get(p.id) ?? 0);
        if (!row || p.qty > left) {
          return NextResponse.json({ error: 'Ese plato ya se devolvió o no es de este pedido.', code: 'item_already_refunded' satisfies RefundErrorCode }, { status: 409 });
        }
        const value = Math.round((num(row.line_total) / ordered) * p.qty * 100) / 100;
        values.push(value);
        removed += value;
        pickedRows.push({ id: p.id, name: String(row.product_name ?? ''), qty: p.qty, amount: 0 });
      }
      const quote = quoteRemoval({
        subtotal: rows.reduce((s, r) => s + num(r.line_total), 0),
        lineTotal: Math.round(removed * 100) / 100, qty: 1, removeQty: 1,
        discount: num(order.discount_amount), total: num(order.total),
        tip: num(order.tip_amount), deliveryFee: num(order.delivery_fee),
        taxRate: num(restRes.data?.tax_rate), taxIncluded: restRes.data?.tax_included === true,
      });
      const itemsCents = Math.round(quote.amount * 100);
      // Lo de cada plato, en proporción (solo para el registro).
      pickedRows = pickedRows.map((r, i) => ({ ...r, amount: removed > 0 ? Math.round((quote.amount * values[i] / removed) * 100) / 100 : 0 }));
      // Se puede devolver menos que los platos (no más).
      cents = Number.isFinite(cents) && cents >= 1 ? Math.min(cents, itemsCents) : itemsCents;
      // Clave de Stripe por plato + lo ya devuelto: dos tablets que devuelven el
      // mismo plato a la vez reciben EL MISMO reembolso (sale una sola vez).
      itemsKey = `${picked.map((p) => `${p.id}x${p.qty}`).sort().join(',')}:${(pastRes.data ?? []).length}`;
    }

    // El cobro en la cuenta del restaurante: confirma que es de este pedido
    // (metadata.order_id, como paymentBelongsToOrder) y cuánto queda.
    let chargedCents = 0;
    let refundedBefore = 0;
    try {
      const c = await readChargeRefund(pi, stripeAccount);
      if (c.orderId !== order.id) {
        captureError(new Error('Refund blocked: PI metadata.order_id mismatch'), { route: '/api/payments/refund-amount', orderId: order.id });
        return NextResponse.json({ error: 'Este pago no corresponde a la orden. Devuélvelo desde tu panel de Stripe.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 409 });
      }
      chargedCents = c.chargedCents;
      refundedBefore = c.refundedCents;
    } catch (err) {
      logger.error('Could not read the charge from Stripe', { orderId: order.id, error: err instanceof Error ? err.message : String(err) });
      return NextResponse.json({ error: 'No pudimos leer el pago en Stripe. Inténtalo de nuevo.', code: 'stripe_failed' satisfies RefundErrorCode }, { status: 502 });
    }
    const remaining = chargedCents - refundedBefore;
    if (all) cents = remaining;
    // En curso: siempre queda algo (lo demás se cancela).
    if (!closed && remaining >= 1 && cents >= remaining) {
      return NextResponse.json({ error: 'Para devolver todo, cancela el pedido.', code: 'use_cancel' satisfies RefundErrorCode, remaining: remaining / 100 }, { status: 409 });
    }
    if (cents < 1 || cents > remaining) {
      return NextResponse.json({
        error: remaining < 1 ? 'Este pago ya se devolvió entero.' : 'El monto es mayor que lo que queda por devolver.',
        code: 'invalid_request' satisfies RefundErrorCode,
        remaining: remaining / 100,
      }, { status: 409 });
    }

    let refundCents = cents;
    let refundId: string | null = null;
    // Reintento con la misma clave: Stripe devuelve el reembolso de antes
    // (creado antes de este pedido) → no se vuelve a mandar el email.
    const startedSec = Math.floor(Date.now() / 1000) - 2;
    let replayed = false;
    try {
      const refund = await refundStripePayment(pi, stripeAccount, {
        reason: 'requested_by_customer',
        amount: cents,
        metadata: { order_id: order.id },
        // Doble toque o reintento tras perder la respuesta = mismo reembolso.
        idempotencyKey: byItems ? `refund-items:${order.id}:${itemsKey}` : `refund-amount:${order.id}:${requestId}`,
      });
      if (refund.status === 'failed') throw new Error('refund failed');
      refundCents = refund.amount ?? cents;
      refundId = refund.id ?? null;
      replayed = typeof refund.created === 'number' && refund.created < startedSec;
    } catch (err) {
      // Otra tablet devolvió esos mismos platos con otro monto en el mismo
      // instante: la plata salió una sola vez, por la otra.
      const e = err as { type?: unknown; rawType?: unknown } | null;
      if (byItems && (e?.type === 'StripeIdempotencyError' || e?.rawType === 'idempotency_error')) {
        return NextResponse.json({ error: 'Ese plato ya se devolvió.', code: 'item_already_refunded' satisfies RefundErrorCode }, { status: 409 });
      }
      logger.error('Stripe refund rejected', { orderId: order.id, error: err instanceof Error ? err.message : String(err) });
      captureError(err, { route: '/api/payments/refund-amount', orderId: order.id });
      return NextResponse.json(
        { error: 'Stripe rechazó el reembolso. Si el saldo de tu cuenta de Stripe no alcanza, espera a recibir nuevos pagos.', code: 'stripe_rejected' satisfies RefundErrorCode },
        { status: 502 },
      );
    }

    // Lo devuelto se vuelve a leer de Stripe: si fue un reintento, Stripe
    // devolvió el reembolso de antes y sumar `cents` lo contaría dos veces.
    let refundedNow = refundedBefore + refundCents;
    try {
      refundedNow = (await readChargeRefund(pi, stripeAccount)).refundedCents;
    } catch (err) {
      logger.warn('Could not re-read the charge after the refund', { orderId: order.id, error: err instanceof Error ? err.message : String(err) });
    }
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

    // Se anota siempre (también en un reintento: si la primera vez se cortó antes
    // de anotar, queda). Si otra tablet ya anotó este mismo reembolso → 'dup'.
    const recorded = await recordRefund({
      restaurantId: order.restaurant_id as string, orderId: order.id, kind: 'partial', amount: refundCents / 100,
      reason: reason === 'other' ? note : reason, note: reason === 'other' ? null : note || null,
      items: pickedRows, via: auth.via, stripeRefundId: refundId, requestId,
    });
    if (!replayed && recorded !== 'dup') {
      // El seguimiento del cliente se entera al momento (antes no: solo el correo).
      void broadcastOrderUpdate(order.id, order.status as string);
      if (auth.via === 'tablet') {
        await notifyOwnerOfTabletRefund({
          restaurantId: order.restaurant_id as string, orderNumber: order.order_number as string,
          customerName: (order.customer_name as string | null) ?? null, amount: refundCents / 100, cancelled: false,
          reason: reason === 'other' ? note : reason, items: pickedRows.map((r) => `${r.qty}× ${r.name}`),
        });
      }
      afterResponse(async () => {
        const { loadCustomerEmailOrder, sendCustomerEmail } = await import('@/lib/notifications/customer-email-data');
        const { buildRefundEmail } = await import('@/lib/notifications/customer-email');
        const data = await loadCustomerEmailOrder(order.id);
        if (!data?.customerEmail || !data.notificationsOn) return;
        const ok = await sendCustomerEmail(data, buildRefundEmail(data.ctx, { amount: refundCents / 100, full }));
        await createAdminClient().from('order_notification_log').insert({
          order_id: order.id, restaurant_id: order.restaurant_id, event: 'email_refund', channel: 'email', success: ok,
        });
      });
    }

    logger.info('Partial/full refund without cancel', { orderId: order.id, cents: refundCents, full, reason, via: auth.via });
    return NextResponse.json({ success: true, refunded_now: refundCents / 100, refunded_amount: refundedNow / 100, full });
  } catch (err) {
    captureError(err, { route: '/api/payments/refund-amount' });
    logger.error('refund-amount error', { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'Error interno al procesar el reembolso.', code: 'internal_error' satisfies RefundErrorCode }, { status: 500 });
  }
}
