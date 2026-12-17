/**
 * Motivos de cancelación y de devolución del Counter (reembolsos 2026-12-17).
 *
 * Se guarda el código (orders.cancellation_reason, order_refunds.reason), no el
 * texto: el cliente lo recibe en SU idioma y algunos motivos nunca le llegan
 * ("pedido sospechoso"). "Otro" guarda lo que escribió el restaurante, tal cual.
 * Sacados de las listas de Uber Eats (cancel API), Shopify (OrderCancelReason)
 * y Toast (void reasons). Nunca "invita la casa" (Pedro 2026-12-17).
 */

export const CANCEL_REASON_CODES = [
  'customer_asked',
  'item_out',
  'too_busy',
  'closed',
  'cant_meet_note',
  'duplicate',
  'restaurant_error',
  'out_of_zone',
  'suspicious',
] as const;
export type CancelReasonCode = (typeof CANCEL_REASON_CODES)[number];

export const REFUND_REASON_CODES = [
  'missing_item',
  'wrong_item',
  'bad_quality',
  'late',
  'overcharged',
  'not_delivered',
  'other',
] as const;
export type RefundReasonCode = (typeof REFUND_REASON_CODES)[number];

/** Motivos que se devuelven eligiendo platos: el monto sale de lo que costaron. */
export const ITEM_REFUND_REASONS: readonly RefundReasonCode[] = ['missing_item', 'wrong_item', 'bad_quality'];
/** Monto libre (no se puede atar a un plato). Con "otro" además se escribe por qué. */
export const FREE_AMOUNT_REFUND_REASONS: readonly RefundReasonCode[] = ['late', 'overcharged', 'not_delivered', 'other'];

type L = { es: string; en: string };

const CANCEL_STAFF: Record<CancelReasonCode, L> = {
  customer_asked: { es: 'El cliente pidió cancelar', en: 'Customer asked to cancel' },
  item_out: { es: 'Se acabó un plato', en: 'An item ran out' },
  too_busy: { es: 'Demasiados pedidos', en: 'Too many orders' },
  closed: { es: 'Cocina o restaurante cerrado', en: 'Kitchen or restaurant closed' },
  cant_meet_note: { es: 'No podemos cumplir una nota (alergia, pedido especial)', en: "Can't meet a request (allergy, special order)" },
  duplicate: { es: 'Pedido duplicado', en: 'Duplicate order' },
  restaurant_error: { es: 'Error del restaurante al tomar el pedido', en: 'Restaurant error taking the order' },
  out_of_zone: { es: 'Dirección fuera de zona', en: 'Address out of delivery zone' },
  suspicious: { es: 'Pedido sospechoso', en: 'Suspicious order' },
};

/** Lo que lee el cliente en el correo. null = no se le muestra motivo. */
const CANCEL_CUSTOMER: Record<CancelReasonCode, L | null> = {
  customer_asked: { es: 'Lo cancelamos como pediste', en: 'Cancelled as you asked' },
  item_out: { es: 'Se acabó algo de tu pedido', en: 'Something in your order ran out' },
  too_busy: { es: 'Tenemos demasiados pedidos en este momento', en: 'We have too many orders right now' },
  closed: { es: 'La cocina ya cerró', en: 'The kitchen is closed' },
  cant_meet_note: { es: 'No podemos preparar tu pedido como lo pediste', en: "We can't prepare your order the way you asked" },
  duplicate: { es: 'Era un pedido repetido', en: 'It was a duplicate order' },
  restaurant_error: { es: 'Fue un error nuestro', en: 'It was our mistake' },
  out_of_zone: { es: 'Tu dirección está fuera de nuestra zona de entrega', en: 'Your address is outside our delivery area' },
  suspicious: null,
};

const REFUND_STAFF: Record<RefundReasonCode, L> = {
  missing_item: { es: 'Faltó un plato', en: 'Missing item' },
  wrong_item: { es: 'Plato equivocado', en: 'Wrong item' },
  bad_quality: { es: 'Plato mal preparado (frío, quemado, mal hecho)', en: 'Item not right (cold, burnt, badly made)' },
  late: { es: 'Llegó tarde', en: 'Arrived late' },
  overcharged: { es: 'Se cobró de más', en: 'Charged too much' },
  not_delivered: { es: 'El pedido no llegó', en: 'Order never arrived' },
  other: { es: 'Otro', en: 'Other' },
};

const pick = (l: L, en: boolean) => (en ? l.en : l.es);

export function isCancelReasonCode(v: unknown): v is CancelReasonCode {
  return typeof v === 'string' && (CANCEL_REASON_CODES as readonly string[]).includes(v);
}

export function isRefundReasonCode(v: unknown): v is RefundReasonCode {
  return typeof v === 'string' && (REFUND_REASON_CODES as readonly string[]).includes(v);
}

/** Motivos de cancelación para el Counter; "fuera de zona" solo en delivery. */
export function cancelReasonsFor(orderType: string | null | undefined): CancelReasonCode[] {
  return CANCEL_REASON_CODES.filter((c) => c !== 'out_of_zone' || orderType === 'delivery');
}

/** Motivos de devolución; "no llegó" solo en delivery. */
export function refundReasonsFor(orderType: string | null | undefined): RefundReasonCode[] {
  return REFUND_REASON_CODES.filter((c) => c !== 'not_delivered' || orderType === 'delivery');
}

export function cancelReasonLabel(code: CancelReasonCode, en: boolean): string {
  return pick(CANCEL_STAFF[code], en);
}

export function refundReasonLabel(code: RefundReasonCode, en: boolean): string {
  return pick(REFUND_STAFF[code], en);
}

/**
 * Motivo guardado → texto para el Counter. Un código conocido se traduce; lo
 * demás (pedidos viejos con texto, "Otro" escrito a mano) se muestra tal cual.
 */
export function storedCancelReasonForStaff(stored: string | null | undefined, en: boolean): string {
  const s = (stored ?? '').trim();
  return isCancelReasonCode(s) ? cancelReasonLabel(s, en) : s;
}

/** Motivo guardado → texto del correo al cliente, o null si no se le muestra. */
export function storedCancelReasonForCustomer(stored: string | null | undefined, en: boolean): string | null {
  const s = (stored ?? '').trim();
  if (!s) return null;
  if (isCancelReasonCode(s)) {
    const l = CANCEL_CUSTOMER[s];
    return l ? pick(l, en) : null;
  }
  return s;
}

/** order_refunds.reason → texto para el dueño (historial, correo). */
export function storedRefundReasonForStaff(stored: string | null | undefined, en: boolean): string {
  const s = (stored ?? '').trim();
  if (isRefundReasonCode(s)) return refundReasonLabel(s, en);
  if (isCancelReasonCode(s)) return cancelReasonLabel(s, en);
  return s;
}
