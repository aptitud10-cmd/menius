/**
 * Disputas (contracargos) y avisos tempranos de fraude.
 *
 * Direct charges (decisión de Pedro, 2026-12-10): el cobro vive en la cuenta
 * Stripe del restaurante, así que la disputa, el monto y las multas son del
 * restaurante y se manejan en SU panel de Stripe. MENIUS no cobra ni paga
 * nada; solo ayuda:
 *
 * - Disputa abierta: se precarga la evidencia del pedido en la disputa (sin
 *   enviarla) y se le avisa al dueño qué hacer y hasta cuándo.
 * - Disputa cerrada: se le avisa al dueño si ganó o perdió.
 * - Aviso temprano de fraude (lo manda el banco antes de que llegue la
 *   disputa): si el cobro es de $15 o menos se devuelve solo — Stripe lo
 *   recomienda para montos hasta la multa — y si es mayor se le avisa al dueño
 *   para que decida.
 *
 * Todo se hace en la cuenta del restaurante (`stripeAccount`, la del evento).
 */
import type Stripe from 'stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import type { getStripe } from '@/lib/stripe';
import { refundStripePayment, isAlreadyRefundedError } from '@/lib/payments/stripe-refund';
import { idOf, formatCents, findOrderForAlert, emailRestaurantOwner } from '@/lib/payments/admin-alerts';
import { parseUnavailable } from '@/lib/orders/item-unavailable';

const logger = createLogger('payments-disputes');

type StripeClient = ReturnType<typeof getStripe>;

/** Multa de Stripe por disputa en EE.UU. (support.stripe.com, "June 2025 pricing updates for disputes"). */
export const DISPUTE_FEE_CENTS = 1500;
/** Aviso de fraude: hasta este monto se devuelve solo (Stripe: "at or below your dispute fee"). */
export const EFW_AUTO_REFUND_MAX_CENTS = DISPUTE_FEE_CENTS;

export interface DisputeLike {
  id: string;
  amount: number;
  currency?: string;
  reason?: string;
  charge: string | { id: string };
  payment_intent?: string | { id: string } | null;
  status: string;
  evidence_details?: { due_by?: number | null; submission_count?: number | null } | null;
}

// ─── Evidencia precargada ───────────────────────────────────────────────────

export type EvidenceInput = {
  order: {
    order_number: string;
    created_at: string;
    order_type: string | null;
    total: number | string;
    /**
     * Todo lo devuelto a la tarjeta ("No hay", reembolsos del Counter o del
     * panel de Stripe). Migración 20261213.
     */
    refunded_amount?: number | string | null;
    /** Platos quitados con "No hay": bajaron orders.total. */
    unavailable_items?: unknown;
    customer_name: string | null;
    customer_email: string | null;
    customer_phone: string | null;
    delivery_address: string | null;
    customer_arrived_at: string | null;
    driver_picked_up_at: string | null;
    driver_delivered_at: string | null;
    delivery_photo_url: string | null;
  };
  restaurant: { name: string; slug: string; address: string | null; timezone: string | null };
  items: { product_name: string | null; variant_name: string | null; qty: number; line_total: number | string }[];
  history: { to_status: string; created_at: string }[];
  notifications: { event: string; channel: string; created_at: string }[];
  appUrl: string;
};

const STATUS_EN: Record<string, string> = {
  confirmed: 'Order accepted by the restaurant',
  preparing: 'Preparation started',
  ready: 'Order ready',
  delivered: 'Order completed (handed to the customer)',
  cancelled: 'Order cancelled',
};

/**
 * Cobrado / devuelto. "No hay" bajó orders.total y devolvió esos platos a la
 * tarjeta: lo cobrado es total + eso. refunded_amount es TODO lo devuelto
 * (también reembolsos del Counter o del panel de Stripe), así que no se asume
 * que todo fue por platos agotados.
 */
function amountsLine(order: EvidenceInput['order'], money: (v: number) => string): string {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const total = Number(order.total) || 0;
  const soldOut = r2(parseUnavailable(order.unavailable_items)
    .filter((e) => e.refund === 'card')
    .reduce((s, e) => s + e.amount, 0));
  const charged = r2(total + soldOut);
  const refunded = r2(Math.max(Number(order.refunded_amount ?? 0) || 0, soldOut));
  if (refunded <= 0) return `Total charged: ${money(charged)}.`;
  const other = r2(refunded - soldOut);
  if (other <= 0) {
    return `Total charged: ${money(charged)}; ${money(soldOut)} was refunded for items that were sold out, so the final amount is ${money(total)}.`;
  }
  const parts = soldOut > 0
    ? `${money(soldOut)} for items that were sold out and ${money(other)} as an additional refund`
    : `${money(refunded)}`;
  return `Total charged: ${money(charged)}. Refunded to the cardholder: ${parts}, so the amount kept is ${money(Math.max(0, r2(charged - refunded)))}.`;
}

/**
 * Evidencia para el banco, en inglés (los bancos son de EE.UU.) y solo con
 * hechos que están en la base: qué se pidió, cuándo, y cada paso del pedido.
 */
export function buildDisputeEvidence(input: EvidenceInput): Stripe.DisputeUpdateParams.Evidence {
  const { order, restaurant, items, history, notifications } = input;
  const tz = restaurant.timezone || 'America/New_York';
  const at = (iso: string) =>
    // dateStyle no se puede combinar con timeZoneName (TypeError): campos sueltos.
    new Date(iso).toLocaleString('en-US', {
      timeZone: tz, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    });
  const money = (v: number | string) => `$${Number(v).toFixed(2)}`;
  const isDelivery = order.order_type === 'delivery';
  const kind = isDelivery ? 'delivery' : order.order_type === 'dine_in' ? 'dine-in' : 'pickup';

  const itemLines = items.map((i) =>
    `${i.qty} x ${i.product_name || 'item'}${i.variant_name ? ` (${i.variant_name})` : ''} ${money(i.line_total)}`);

  const product_description = [
    `Online ${kind} food order #${order.order_number} placed by the cardholder at ${restaurant.name}${restaurant.address ? `, ${restaurant.address}` : ''}.`,
    itemLines.length ? `Items: ${itemLines.join('; ')}.` : '',
    amountsLine(order, money),
  ].filter(Boolean).join(' ');

  const events: { iso: string; text: string }[] = [{ iso: order.created_at, text: 'Order placed online and paid by card.' }];
  for (const h of history) events.push({ iso: h.created_at, text: `${STATUS_EN[h.to_status] ?? `Status: ${h.to_status}`}.` });
  if (order.customer_arrived_at) events.push({ iso: order.customer_arrived_at, text: 'Customer reported arriving at the restaurant.' });
  if (order.driver_picked_up_at) events.push({ iso: order.driver_picked_up_at, text: 'Driver picked up the order.' });
  if (order.driver_delivered_at) events.push({ iso: order.driver_delivered_at, text: `Order delivered${order.delivery_address ? ` to ${order.delivery_address}` : ''}.` });
  // eta_window:* es solo la marca de la ventana ya avisada (va junto a email_eta), no otro aviso.
  for (const n of notifications) if (!n.event.startsWith('eta_window:')) events.push({ iso: n.created_at, text: `Update "${n.event}" sent to the customer by ${n.channel}.` });
  events.sort((a, b) => new Date(a.iso).getTime() - new Date(b.iso).getTime());

  const header = [
    `Order #${order.order_number} — ${restaurant.name}`,
    `Customer: ${order.customer_name || '—'} · ${order.customer_email || 'no email'} · ${order.customer_phone || 'no phone'}`,
  ];
  if (isDelivery && order.delivery_address) header.push(`Delivery address given by the customer: ${order.delivery_address}`);
  if (order.delivery_photo_url) header.push('A photo of the delivered order is on file.');

  const uncategorized_text = [
    ...header,
    '',
    'Timeline:',
    ...events.map((e) => `${at(e.iso)} — ${e.text}`),
    '',
    `Restaurant refund policy: ${input.appUrl}/${restaurant.slug}/legal/refunds`,
  ].join('\n').slice(0, 20_000);

  return {
    ...(order.customer_name ? { customer_name: order.customer_name } : {}),
    ...(order.customer_email ? { customer_email_address: order.customer_email } : {}),
    service_date: new Date(order.created_at).toLocaleDateString('en-CA', { timeZone: tz }),
    product_description,
    uncategorized_text,
    ...(isDelivery && order.delivery_address ? { shipping_address: order.delivery_address } : {}),
  };
}

/** Carga el pedido y deja la evidencia en Stripe SIN enviarla (submit: false). Nunca lanza. */
export async function stageDisputeEvidence(stripe: StripeClient, disputeId: string, orderId: string, stripeAccount: string): Promise<boolean> {
  try {
    const db = createAdminClient();
    const { data: order } = await db
      .from('orders')
      .select('order_number, created_at, order_type, total, refunded_amount, unavailable_items, customer_name, customer_email, customer_phone, delivery_address, customer_arrived_at, driver_picked_up_at, driver_delivered_at, delivery_photo_url, restaurants(name, slug, address, timezone)')
      .eq('id', orderId)
      .maybeSingle();
    if (!order) return false;
    const restRaw = (order as { restaurants?: unknown }).restaurants;
    const restaurant = (Array.isArray(restRaw) ? restRaw[0] : restRaw) as EvidenceInput['restaurant'] | null;
    if (!restaurant) return false;

    const [{ data: items }, { data: history }, { data: notifications }] = await Promise.all([
      db.from('order_items').select('product_name, variant_name, qty, line_total').eq('order_id', orderId),
      db.from('order_status_history').select('to_status, created_at').eq('order_id', orderId).order('created_at', { ascending: true }),
      db.from('order_notification_log').select('event, channel, created_at').eq('order_id', orderId).eq('success', true).order('created_at', { ascending: true }),
    ]);

    const evidence = buildDisputeEvidence({
      order: order as unknown as EvidenceInput['order'],
      restaurant,
      items: (items ?? []) as EvidenceInput['items'],
      history: (history ?? []) as EvidenceInput['history'],
      notifications: (notifications ?? []) as EvidenceInput['notifications'],
      appUrl: process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app',
    });
    await stripe.disputes.update(disputeId, { evidence, submit: false }, { stripeAccount });
    return true;
  } catch (err) {
    logger.error('Could not stage dispute evidence', { disputeId, orderId, error: err instanceof Error ? err.message : String(err) });
    captureError(err, { disputeId, orderId, step: 'stage-evidence' });
    return false;
  }
}

// ─── Aviso al dueño ─────────────────────────────────────────────────────────

/** Motivo de Stripe en palabras del dueño. */
function reasonText(reason: string | undefined, en: boolean): string {
  const map: Record<string, [string, string]> = {
    fraudulent: ['Says they did not make the purchase', 'Dice que no hizo la compra'],
    unrecognized: ["Doesn't recognize the charge", 'No reconoce el cobro'],
    product_not_received: ['Says the order never arrived', 'Dice que no recibió el pedido'],
    product_unacceptable: ['Says the order was wrong or in bad condition', 'Dice que el pedido llegó mal'],
    duplicate: ['Says they were charged twice', 'Dice que le cobraron dos veces'],
    credit_not_processed: ['Says a promised refund never came', 'Dice que no le llegó un reembolso prometido'],
  };
  const m = reason ? map[reason] : undefined;
  return m ? (en ? m[0] : m[1]) : (reason ?? '—');
}

function dueByText(dispute: DisputeLike, en: boolean): string {
  const due = dispute.evidence_details?.due_by;
  if (!due) return en ? 'as soon as possible' : 'lo antes posible';
  return new Date(due * 1000).toLocaleDateString(en ? 'en-US' : 'es', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' });
}

// ─── Eventos ────────────────────────────────────────────────────────────────

const DISPUTES_URL = 'https://dashboard.stripe.com/disputes';

/** charge.dispute.created: evidencia precargada en la cuenta del restaurante + aviso al dueño. */
export async function handleDisputeCreated(stripe: StripeClient, dispute: DisputeLike, stripeAccount: string) {
  const pi = idOf(dispute.payment_intent);
  const order = pi ? await findOrderForAlert({ paymentIntentId: pi, stripeAccount }) : null;
  const staged = order ? await stageDisputeEvidence(stripe, dispute.id, order.id, stripeAccount) : false;
  const amount = formatCents(dispute.amount, dispute.currency);

  logger.warn('Stripe dispute opened', { disputeId: dispute.id, stripeAccount, paymentIntent: pi, orderId: order?.id ?? null, amount: dispute.amount });
  if (!order) return;

  const n = order.order_number;
  await emailRestaurantOwner(order.id, (en) => ({
    subject: en ? `A customer disputed a card charge — order #${n}` : `Un cliente desconoció un cobro — pedido #${n}`,
    title: en ? 'A customer disputed a card charge' : 'Un cliente desconoció un cobro con tarjeta',
    intro: en
      ? `A customer's bank opened a chargeback for ${amount} on order #${n}. Stripe handles it in your account: go to ${DISPUTES_URL}. ${staged ? 'We already loaded the order details as evidence, without submitting them: review them, add anything that helps (a delivery photo, messages with the customer) and submit' : 'Add the evidence (order details, a delivery photo, messages with the customer) and submit it'} before ${dueByText(dispute, true)}. If nobody answers in time, the dispute is lost.`
      : `El banco de un cliente abrió un contracargo por ${amount} del pedido #${n}. Stripe lo maneja en tu cuenta: entra a ${DISPUTES_URL}. ${staged ? 'Ya dejamos cargados los datos del pedido como evidencia, sin enviarlos: revísalos, agrega lo que ayude (foto de la entrega, mensajes con el cliente) y envíalos' : 'Carga la evidencia (datos del pedido, foto de la entrega, mensajes con el cliente) y envíala'} antes del ${dueByText(dispute, false)}. Si nadie responde a tiempo, la disputa se pierde.`,
    rows: [
      [en ? 'Order' : 'Pedido', `#${n}`],
      [en ? 'Customer' : 'Cliente', order.customer_name ?? '—'],
      [en ? 'Amount' : 'Monto', amount],
      [en ? 'Reason' : 'Motivo', reasonText(dispute.reason, en)],
    ],
  }));
}

/** charge.dispute.closed: aviso al dueño del resultado (el monto lo mueve Stripe en su cuenta). */
export async function handleDisputeClosed(_stripe: StripeClient, dispute: DisputeLike, stripeAccount: string) {
  const pi = idOf(dispute.payment_intent);
  const order = pi ? await findOrderForAlert({ paymentIntentId: pi, stripeAccount }) : null;
  const amount = formatCents(dispute.amount, dispute.currency);
  logger.info('Dispute closed', { disputeId: dispute.id, stripeAccount, status: dispute.status });
  if (!order || (dispute.status !== 'won' && dispute.status !== 'lost')) return;

  const n = order.order_number;
  const won = dispute.status === 'won';
  await emailRestaurantOwner(order.id, (en) => ({
    subject: won
      ? (en ? `Chargeback won — order #${n}` : `Contracargo ganado — pedido #${n}`)
      : (en ? `Chargeback lost — order #${n}` : `Contracargo perdido — pedido #${n}`),
    title: won
      ? (en ? 'The bank sided with you' : 'El banco te dio la razón')
      : (en ? 'The bank sided with the customer' : 'El banco le dio la razón al cliente'),
    intro: won
      ? (en
        ? `The chargeback for ${amount} on order #${n} was resolved in your favor. Stripe returns the amount to your account.`
        : `El contracargo de ${amount} del pedido #${n} se resolvió a tu favor. Stripe te devuelve el monto en tu cuenta.`)
      : (en
        ? `The chargeback for order #${n} was resolved in the customer's favor. Stripe keeps the ${amount} from your account. Details at ${DISPUTES_URL}.`
        : `El contracargo del pedido #${n} se resolvió a favor del cliente. Stripe descuenta los ${amount} de tu cuenta. Detalle en ${DISPUTES_URL}.`),
    rows: [[en ? 'Order' : 'Pedido', `#${n}`], [en ? 'Amount' : 'Monto', amount]],
  }));
}

type EarlyFraudWarningLike = {
  id: string;
  actionable: boolean;
  charge: string | { id: string };
  fraud_type?: string | null;
};

/**
 * radar.early_fraud_warning.created: el banco marcó el cobro como posible
 * fraude; ~40% terminan en disputa (Stripe). Hasta $15 se devuelve solo; más
 * que eso, se le avisa al dueño para que decida. Nunca lanza.
 */
export async function handleEarlyFraudWarning(stripe: StripeClient, efw: EarlyFraudWarningLike, stripeAccount: string) {
  let order: Awaited<ReturnType<typeof findOrderForAlert>> = null;
  let amount = '—';
  /** Qué le pasó al pedido, para el aviso al dueño (null = nada que contarle). */
  let ownerOutcome: 'refunded' | 'flagged' | null = null;
  try {
    const chargeId = idOf(efw.charge);
    if (!chargeId) throw new Error('early fraud warning without charge');
    const charge = await stripe.charges.retrieve(chargeId, {}, { stripeAccount });
    const pi = idOf(charge.payment_intent as string | { id: string } | null);
    order = pi ? await findOrderForAlert({ paymentIntentId: pi, stripeAccount }) : null;
    amount = formatCents(charge.amount, charge.currency);

    if (!efw.actionable || charge.refunded) {
      ownerOutcome = null;
    } else if (pi && order && charge.currency === 'usd' && charge.amount <= EFW_AUTO_REFUND_MAX_CENTS) {
      try {
        await refundStripePayment(pi, stripeAccount, {
          reason: 'fraudulent',
          idempotencyKey: `efw-refund:${efw.id}`,
          metadata: { order_id: order.id, reason: 'early_fraud_warning' },
        });
      } catch (err) {
        if (!isAlreadyRefundedError(err)) throw err;
      }
      await createAdminClient()
        .from('orders')
        .update({ payment_status: 'refunded', updated_at: new Date().toISOString() })
        .eq('id', order.id)
        .eq('payment_status', 'paid');
      ownerOutcome = 'refunded';
    } else {
      ownerOutcome = 'flagged';
    }
  } catch (err) {
    logger.error('Early fraud warning handling failed', { efwId: efw.id, stripeAccount, error: err instanceof Error ? err.message : String(err) });
    captureError(err, { efwId: efw.id, stripeAccount, step: 'early-fraud-warning' });
    // El reembolso automático falló (saldo, cuenta, Stripe caído): el dueño
    // igual tiene que enterarse para decidir él si lo devuelve.
    if (order && efw.actionable) ownerOutcome = 'flagged';
  }

  // El dueño se entera: el reembolso sale de su cuenta, y con más de $15 la
  // decisión de devolverlo (para evitar la disputa) es suya.
  if (order && ownerOutcome) {
    const n = order.order_number;
    const refunded = ownerOutcome === 'refunded';
    await emailRestaurantOwner(order.id, (en) => ({
      subject: refunded
        ? (en ? `Card charge refunded for possible fraud — order #${n}` : `Cobro devuelto por posible fraude — pedido #${n}`)
        : (en ? `Possible fraud on a card charge — order #${n}` : `Posible fraude en un cobro con tarjeta — pedido #${n}`),
      title: refunded
        ? (en ? 'We refunded a charge the bank flagged as fraud' : 'Devolvimos un cobro que el banco marcó como fraude')
        : (en ? 'The bank flagged a charge as possible fraud' : 'El banco marcó un cobro como posible fraude'),
      intro: refunded
        ? (en
          ? `The cardholder's bank flagged the ${amount} charge on order #${n} as possible fraud. Because it is a small amount, we refunded it automatically from your Stripe account: a chargeback would cost a $15 fee plus the amount.`
          : `El banco del titular de la tarjeta marcó como posible fraude el cobro de ${amount} del pedido #${n}. Como es un monto chico, lo devolvimos automáticamente desde tu cuenta de Stripe: un contracargo costaría $15 de comisión más el monto.`)
        : (en
          ? `The cardholder's bank flagged the ${amount} charge on order #${n} as possible fraud. About 4 in 10 of these become chargebacks ($15 fee plus the amount). If the order looks suspicious (a name or address you don't recognize, never picked up), refunding it now from Orders avoids the chargeback. If you know the customer, you can leave it.`
          : `El banco del titular de la tarjeta marcó como posible fraude el cobro de ${amount} del pedido #${n}. Cerca de 4 de cada 10 terminan en contracargo ($15 de comisión más el monto). Si el pedido te parece raro (nombre o dirección que no conoces, nadie lo retiró), devolverlo ahora desde Pedidos evita el contracargo. Si conoces al cliente, puedes dejarlo así.`),
      rows: [
        [en ? 'Order' : 'Pedido', `#${n}`],
        [en ? 'Customer' : 'Cliente', order?.customer_name ?? '—'],
        [en ? 'Amount' : 'Monto', amount],
      ],
    }));
  }
}
