/**
 * "No hay" un plato de un pedido (Counter, tanda 3 Uber 2026-12-12): cuánto
 * baja el total y cómo se le devuelve al cliente. Funciones puras: la ruta
 * api/tenant/orders/[id]/items/unavailable las usa para la vista previa y
 * para el cambio real, así lo que ve la tablet es lo que se cobra.
 */
import { computeTaxAmount } from '@/lib/tax-presets';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface RemovalInput {
  /** Suma de line_total de todos los platos del pedido, antes de quitar. */
  subtotal: number;
  /** line_total y qty del plato que no hay. */
  lineTotal: number;
  qty: number;
  /** Cuántos de ese plato no hay (1..qty). */
  removeQty: number;
  /** orders.discount_amount (promo + lealtad), total, propina, envío. */
  discount: number;
  total: number;
  tip: number;
  deliveryFee: number;
  taxRate: number;
  taxIncluded: boolean;
}

export interface RemovalQuote {
  /** line_total del plato después (0 = se borra la fila). */
  newLineTotal: number;
  newQty: number;
  newDiscount: number;
  newTax: number;
  newTotal: number;
  /** Cuánto baja el total: lo que se devuelve o se deja de cobrar. */
  amount: number;
}

/**
 * Misma cuenta que /api/orders y la ruta de agregar platos (order-pricing):
 * base = subtotal − descuento; impuesto sobre la base; total = base + propina +
 * envío (+ impuesto si se suma aparte). El descuento baja en proporción: una
 * promo del 10 % sobre $40 eran $4; si queda $25 de comida, son $2.50. La
 * propina y el envío no cambian.
 */
export function quoteRemoval(i: RemovalInput): RemovalQuote {
  const newQty = i.qty - i.removeQty;
  const newLineTotal = newQty > 0 ? r2((i.lineTotal / i.qty) * newQty) : 0;
  const newSubtotal = Math.max(0, r2(i.subtotal - (i.lineTotal - newLineTotal)));
  const newDiscount = i.subtotal > 0 ? Math.min(newSubtotal, r2(i.discount * (newSubtotal / i.subtotal))) : 0;
  const base = Math.max(0, newSubtotal - newDiscount);
  const newTax = computeTaxAmount(base, i.taxRate, i.taxIncluded);
  const newTotal = r2(Math.max(0, base + i.tip + i.deliveryFee + (i.taxIncluded ? 0 : newTax)));
  // Contra el total guardado (lo que el cliente pagó o va a pagar), nunca negativo.
  const amount = Math.max(0, r2(i.total - newTotal));
  return { newLineTotal, newQty, newDiscount, newTax, newTotal, amount };
}

export type RefundKind = 'card' | 'manual' | 'none';

/**
 * card: pagado con Stripe (PaymentIntent) → reembolso parcial automático.
 * manual: pagado por Wompi o Mercado Pago → lo devuelve el restaurante desde su panel.
 * none: sin pagar todavía (efectivo, al recibir) → el cliente paga menos.
 */
export function refundKindFor(order: { payment_status?: string | null; payment_method?: string | null; payment_intent_id?: string | null }): RefundKind {
  const paidOnline = order.payment_status === 'paid' && ['online', 'wallet'].includes(String(order.payment_method));
  if (!paidOnline) return 'none';
  return String(order.payment_intent_id ?? '').startsWith('pi_') ? 'card' : 'manual';
}

/** "Wompi" / "Mercado Pago": mismo criterio que api/payments/refund. */
export function manualProvider(paymentIntentId: string | null | undefined): string {
  return /^\d+$/.test(String(paymentIntentId ?? '')) ? 'Mercado Pago' : 'Wompi';
}

export interface UnavailableEntry {
  name: string;
  variant: string | null;
  qty: number;
  amount: number;
  refund: RefundKind;
  at: string;
}

/** Lee orders.unavailable_items sin confiar en la forma (jsonb). */
export function parseUnavailable(raw: unknown): UnavailableEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((e): UnavailableEntry[] => {
    if (!e || typeof e !== 'object') return [];
    const o = e as Record<string, unknown>;
    const name = typeof o.name === 'string' ? o.name : '';
    const qty = Number(o.qty);
    if (!name || !Number.isFinite(qty) || qty <= 0) return [];
    const refund = o.refund === 'card' || o.refund === 'manual' ? o.refund : 'none';
    return [{
      name,
      variant: typeof o.variant === 'string' && o.variant ? o.variant : null,
      qty,
      amount: Number.isFinite(Number(o.amount)) ? Number(o.amount) : 0,
      refund,
      at: typeof o.at === 'string' ? o.at : '',
    }];
  });
}

/** Estados en los que todavía se puede quitar un plato (antes de "Listo"). */
export const UNAVAILABLE_EDITABLE = ['pending', 'confirmed', 'preparing', 'almost_ready'] as const;
