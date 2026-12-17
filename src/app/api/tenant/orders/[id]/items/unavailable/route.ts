export const dynamic = 'force-dynamic';

/**
 * "No hay" un plato de un pedido (Counter, tanda 3 Uber 2026-12-12).
 *
 * POST { item_id, qty, expected_qty, dry_run? }
 *  - dry_run: solo la cuenta (total nuevo y cuánto se devuelve) para que la
 *    tablet lo muestre antes de confirmar. No cambia nada.
 *  - Si no: quita `qty` de ese plato (o la fila entera), baja el total con su
 *    impuesto y su parte del descuento, devuelve esa parte a la tarjeta si se
 *    pagó con Stripe, lo anota en orders.unavailable_items y avisa al cliente.
 *  - expected_qty = la cantidad que vio la pantalla: si otra tablet ya lo
 *    cambió, 409 { error: 'changed' } y no se toca nada (ni se devuelve plata).
 *  - El último plato del pedido no se quita: 409 { error: 'last_item' } y la
 *    pantalla ofrece cancelar el pedido (el camino de siempre).
 * La tablet puede hacerlo sin PIN (Pedro 2026-12-12): solo baja lo que paga el
 * cliente y el reembolso va siempre a su propia tarjeta. Agotar el plato en el
 * menú es otra llamada (POST /api/products/stock) que hace la pantalla.
 */

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenant } from '@/lib/auth/get-tenant';
import { isSameOriginJson } from '@/lib/device-pairing';
import { checkRateLimitAsync } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { broadcastOrderUpdate } from '@/lib/realtime/broadcast-order';
import { afterResponse } from '@/lib/server/after-response';
import { refundStripePayment, paymentBelongsToOrder } from '@/lib/payments/stripe-refund';
import { syncRefundedFromStripe } from '@/lib/payments/sync-refunded';
import {
  quoteRemoval, refundKindFor, manualProvider, UNAVAILABLE_EDITABLE,
  type UnavailableEntry,
} from '@/lib/orders/item-unavailable';

const logger = createLogger('order-item-unavailable');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { 'Cache-Control': 'no-store' };
const isQty = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 99;

type OrderRow = {
  id: string; order_number: string; status: string; restaurant_id: string;
  total: number | string | null; tax_amount: number | string | null; tip_amount: number | string | null;
  delivery_fee: number | string | null; discount_amount: number | string | null;
  payment_method: string | null; payment_status: string | null; payment_intent_id: string | null;
  stripe_account_id: string | null; unavailable_items: unknown; refunded_amount: number | string | null;
};
type ItemRow = {
  id: string; qty: number; line_total: number | string;
  product_name: string | null; variant_name: string | null;
  products: { name: string | null } | null; product_variants: { name: string | null } | null;
};

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  if (!isSameOriginJson(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { id: orderId } = await props.params;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const itemId = body?.item_id;
    const removeQty = body?.qty;
    const expectedQty = body?.expected_qty;
    const dryRun = body?.dry_run === true;
    if (!UUID.test(orderId) || typeof itemId !== 'string' || !UUID.test(itemId) || !isQty(removeQty) || !isQty(expectedQty)) {
      return NextResponse.json({ error: 'invalid' }, { status: 400 });
    }
    if (removeQty > expectedQty) return NextResponse.json({ error: 'invalid' }, { status: 400 });

    const tenant = await getTenant({ allowDevice: true });
    if (!tenant) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

    if (!dryRun) {
      const { allowed } = await checkRateLimitAsync(`item-unavailable:r:${tenant.restaurantId}`, { limit: 60, windowSec: 600 });
      if (!allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
    }

    // Service role con el pedido acotado al restaurante de la sesión: la base no
    // deja que una tablet cambie montos (guard_tablet_orders_money) y estas
    // columnas son solo del servidor (guard_order_payment_columns).
    const db = createAdminClient();
    const [orderRes, itemsRes, restRes] = await Promise.all([
      db.from('orders')
        .select('id, order_number, status, restaurant_id, total, tax_amount, tip_amount, delivery_fee, discount_amount, payment_method, payment_status, payment_intent_id, stripe_account_id, unavailable_items, refunded_amount')
        .eq('id', orderId)
        .eq('restaurant_id', tenant.restaurantId)
        .maybeSingle(),
      db.from('order_items')
        .select('id, qty, line_total, product_name, variant_name, products ( name ), product_variants ( name )')
        .eq('order_id', orderId),
      db.from('restaurants').select('tax_rate, tax_included').eq('id', tenant.restaurantId).maybeSingle(),
    ]);
    const readErr = orderRes.error ?? itemsRes.error ?? restRes.error;
    if (readErr) {
      logger.error('order read failed', { orderId, error: readErr.message });
      return NextResponse.json({ error: 'read_failed' }, { status: 500 });
    }
    const order = orderRes.data as OrderRow | null;
    const itemsData = itemsRes.data;
    const rest = restRes.data;
    if (!order) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    if (!(UNAVAILABLE_EDITABLE as readonly string[]).includes(order.status)) {
      return NextResponse.json({ error: 'not_editable' }, { status: 409 });
    }
    // Pago online todavía sin confirmar: el PaymentIntent ya tiene el monto viejo
    // y el cliente pagaría de más. Se cancela y se rehace, como antes.
    if (['online', 'wallet'].includes(String(order.payment_method)) && order.payment_status !== 'paid') {
      return NextResponse.json({ error: 'awaiting_payment' }, { status: 409 });
    }
    const items = (itemsData ?? []) as unknown as ItemRow[];
    const item = items.find((i) => i.id === itemId);
    if (!item) return NextResponse.json({ error: 'item_not_found' }, { status: 404 });
    // Ya se devolvió por "Devolver una parte" (reembolsos 2026-12-17): "No hay"
    // lo devolvería otra vez. Sin la tabla (migración sin aplicar) sigue como antes.
    const { data: past } = await db.from('order_refunds').select('items').eq('order_id', orderId);
    const refundedBefore = (past ?? []).some((r) => Array.isArray(r.items)
      && (r.items as { id?: unknown }[]).some((it) => it?.id === item.id));
    if (refundedBefore) return NextResponse.json({ error: 'already_refunded' }, { status: 409, headers: NO_STORE });
    if (Number(item.qty) !== expectedQty) {
      return NextResponse.json({ error: 'changed', qty: Number(item.qty) }, { status: 409, headers: NO_STORE });
    }
    const unitsLeft = items.reduce((s, i) => s + Number(i.qty), 0) - removeQty;
    if (unitsLeft <= 0) return NextResponse.json({ error: 'last_item' }, { status: 409, headers: NO_STORE });

    const quote = quoteRemoval({
      subtotal: items.reduce((s, i) => s + num(i.line_total), 0),
      lineTotal: num(item.line_total),
      qty: Number(item.qty),
      removeQty,
      discount: num(order.discount_amount),
      total: num(order.total),
      tip: num(order.tip_amount),
      deliveryFee: num(order.delivery_fee),
      taxRate: num(rest?.tax_rate),
      taxIncluded: rest?.tax_included === true,
    });
    // Un plato de $0 no mueve plata: la entrada dice "none", no "vuelven $0.00".
    const refund = quote.amount > 0 ? refundKindFor(order) : 'none';
    const provider = refund === 'manual' ? manualProvider(order.payment_intent_id) : null;
    // Con tarjeta, dejar el cobro en $0 con platos todavía en el pedido hace que
    // Stripe lo dé por devuelto entero (charge.refunded) en plena preparación.
    if (refund === 'card' && quote.newTotal <= 0) {
      return NextResponse.json({ error: 'last_item' }, { status: 409, headers: NO_STORE });
    }

    if (dryRun) {
      return NextResponse.json({ amount: quote.amount, new_total: quote.newTotal, refund, provider }, { headers: NO_STORE });
    }

    // 1) Plata primero (solo Stripe). Clave de idempotencia = el plato y la
    //    cantidad que vio la pantalla, SIN cuántos se quitan: dos tablets sobre el
    //    mismo plato reciben el mismo reembolso (mismo pedido) o Stripe rechaza la
    //    segunda por parámetros distintos (otra cantidad). Nunca salen dos. El
    //    costo: si Stripe lo rechaza (saldo), ese mismo cambio no se puede
    //    reintentar por 24 h; queda cancelar el pedido o devolverlo desde Stripe.
    let refundId: string | null = null;
    const amountCents = Math.round(quote.amount * 100);
    if (refund === 'card' && amountCents > 0) {
      const stripeAccount = order.stripe_account_id;
      if (!stripeAccount || !order.payment_intent_id) {
        logger.error('Paid Stripe order without account', { orderId });
        return NextResponse.json({ error: 'stripe_account_missing' }, { status: 502 });
      }
      try {
        if (!(await paymentBelongsToOrder(order.payment_intent_id, stripeAccount, order.id))) {
          captureError(new Error('Item refund blocked: PI metadata.order_id mismatch'), { route: 'items/unavailable', orderId });
          return NextResponse.json({ error: 'stripe_mismatch' }, { status: 409 });
        }
        const r = await refundStripePayment(order.payment_intent_id, stripeAccount, {
          reason: 'requested_by_customer',
          amount: amountCents,
          idempotencyKey: `item-unavailable:${item.id}:${expectedQty}`,
          metadata: { order_id: order.id, kind: 'item_unavailable', item_id: item.id },
        });
        if (r.status === 'failed' || r.status === 'canceled') {
          logger.error('Item refund failed', { orderId, refundId: r.id, status: r.status });
          return NextResponse.json({ error: 'stripe_failed' }, { status: 502 });
        }
        refundId = r.id;
      } catch (err: unknown) {
        // Otra tablet mandó el mismo reembolso en el mismo instante (misma clave):
        // la plata sale una sola vez por la otra; acá es "cambió", no "sin saldo".
        const e = err as { type?: unknown; rawType?: unknown } | null;
        if (e?.type === 'StripeIdempotencyError' || e?.rawType === 'idempotency_error') {
          logger.warn('Item refund idempotency conflict', { orderId, itemId: item.id });
          return NextResponse.json({ error: 'changed' }, { status: 409, headers: NO_STORE });
        }
        logger.error('Item refund rejected', { orderId, error: err instanceof Error ? err.message : String(err) });
        captureError(err, { route: 'items/unavailable', orderId, step: 'refund' });
        // Sin saldo en la cuenta Stripe del restaurante, etc.: no se toca el pedido.
        return NextResponse.json({ error: 'stripe_rejected' }, { status: 502 });
      }
    }

    // 2) El plato, condicionado a la cantidad que vio la pantalla.
    const itemWrite = quote.newQty > 0
      ? db.from('order_items').update({ qty: quote.newQty, line_total: quote.newLineTotal }, { count: 'exact' })
          .eq('id', item.id).eq('order_id', orderId).eq('qty', expectedQty)
      : db.from('order_items').delete({ count: 'exact' })
          .eq('id', item.id).eq('order_id', orderId).eq('qty', expectedQty);
    const { error: itemErr, count: changed } = await itemWrite;
    if (itemErr || !changed) {
      if (refundId) {
        // Stripe ya devolvió y el plato cambió entretanto (otra tablet, otra cantidad).
        logger.error('Item refund issued but order item changed — MANUAL CHECK', { orderId, refundId, error: itemErr?.message });
        captureError(new Error('Item refund without item change'), { route: 'items/unavailable', orderId, refundId });
      }
      if (itemErr) {
        logger.error('item update failed', { orderId, error: itemErr.message });
        return NextResponse.json({ error: 'save_failed' }, { status: 500 });
      }
      return NextResponse.json({ error: 'changed' }, { status: 409, headers: NO_STORE });
    }

    // 2b) Dos tablets quitando a la vez los dos últimos platos distintos: cada
    //     una vio "queda otro" y las dos escrituras pasan. Es rarísimo; si pasa,
    //     el pedido quedó vacío (y con tarjeta, quizá devuelto entero): se avisa.
    const { count: left } = await db.from('order_items')
      .select('id', { count: 'exact', head: true }).eq('order_id', orderId);
    if (left === 0) {
      logger.error('Order left without items after concurrent removals — MANUAL CHECK', { orderId, refundId });
      captureError(new Error('Order left without items after item removal'), { route: 'items/unavailable', orderId, refundId });
    }

    // 3) El pedido: total, impuesto, descuento y el registro de lo que no había,
    //    en una sola sentencia que aplica DIFERENCIAS (apply_item_unavailable):
    //    otra tablet quitando otro plato a la vez no pisa este cambio.
    const entry: UnavailableEntry & { by: 'tablet' | 'owner' } = {
      name: item.product_name || item.products?.name || 'Item',
      variant: item.variant_name || item.product_variants?.name || null,
      qty: removeQty,
      amount: quote.amount,
      refund,
      at: new Date().toISOString(),
      // Quién lo hizo (sin PIN): para revisar devoluciones raras.
      by: tenant.isDevice ? 'tablet' : 'owner',
    };
    const { data: applied, error: orderErr } = await db.rpc('apply_item_unavailable', {
      p_order: orderId,
      p_restaurant: tenant.restaurantId,
      p_amount: quote.amount,
      p_tax_delta: Math.round((num(order.tax_amount) - quote.newTax) * 100) / 100,
      p_discount_delta: Math.round((num(order.discount_amount) - quote.newDiscount) * 100) / 100,
      p_refunded: refundId ? quote.amount : 0,
      p_entry: entry,
    });
    const row = (Array.isArray(applied) ? applied[0] : applied) as { total: number; tax_amount: number; discount_amount: number; refunded_amount: number } | null;
    if (orderErr || !row) {
      // El plato ya cambió (y la plata quizá ya volvió): no se revierte. Se registra fuerte.
      logger.error('Order totals not saved after item removal — MANUAL CHECK', { orderId, refundId, error: orderErr?.message ?? 'no row' });
      captureError(new Error(orderErr?.message ?? 'no row'), { route: 'items/unavailable', orderId, refundId, step: 'order' });
    }

    // 4) Seguimiento, repartidor y demás tablets se enteran; el cliente recibe el email.
    // El webhook charge.refunded pudo anotar este reembolso ANTES que la RPC
    // (que suma): lo devuelto queda igual a lo que dice Stripe.
    const pi = order.payment_intent_id;
    const acct = order.stripe_account_id;
    afterResponse(async () => {
      if (refundId && pi && acct) await syncRefundedFromStripe(db, orderId, pi, acct);
      await broadcastOrderUpdate(orderId, order.status);
    });
    afterResponse(() => emailCustomer(order.id, tenant.restaurantId, entry));

    logger.info('Item marked unavailable', { orderId, amount: quote.amount, refund, refundId, userId: tenant.userId, by: entry.by });
    return NextResponse.json({
      ok: true,
      new_qty: quote.newQty,
      new_line_total: quote.newLineTotal,
      // Lo que quedó en la base (con los cambios de otra tablet incluidos).
      new_total: row ? Number(row.total) : quote.newTotal,
      new_tax: row ? Number(row.tax_amount) : quote.newTax,
      new_discount: row ? Number(row.discount_amount) : quote.newDiscount,
      amount: quote.amount,
      refund,
      provider,
      entry,
      refunded_amount: row ? Number(row.refunded_amount) : num(order.refunded_amount),
      totals_saved: !!row,
    }, { headers: NO_STORE });
  } catch (err: unknown) {
    captureError(err, { route: 'items/unavailable', orderId });
    logger.error('item unavailable error', { orderId, error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'internal' }, { status: 500 });
  }
}

async function emailCustomer(orderId: string, restaurantId: string, entry: UnavailableEntry) {
  const { loadCustomerEmailOrder, sendCustomerEmail } = await import('@/lib/notifications/customer-email-data');
  const { buildItemUnavailableEmail } = await import('@/lib/notifications/customer-email');
  const order = await loadCustomerEmailOrder(orderId);
  if (!order?.customerEmail || !order.notificationsOn) return;
  const email = buildItemUnavailableEmail(order.ctx, {
    itemName: entry.variant ? `${entry.name} · ${entry.variant}` : entry.name,
    qty: entry.qty,
    amount: entry.amount,
    refund: entry.refund,
  });
  const ok = await sendCustomerEmail(order, email);
  const { error } = await createAdminClient().from('order_notification_log').insert({
    order_id: orderId, restaurant_id: restaurantId, event: 'email_item_unavailable', channel: 'email', success: ok,
  });
  if (error) logger.warn('notification log insert failed', { orderId, error: error.message });
}
