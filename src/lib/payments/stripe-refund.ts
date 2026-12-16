import { getStripe } from '@/lib/stripe';

export { isStripePaymentIntent } from './stripe-ids';

export const REFUND_SOURCE_KEY = 'source';
export const REFUND_SOURCE_MENIUS = 'menius';

export type StripeRefundReason = 'duplicate' | 'fraudulent' | 'requested_by_customer';

/**
 * Reembolso de un pedido cobrado con direct charge: TOTAL (o lo que queda sin
 * devolver) si no se pasa `amount`; parcial con `amount` en centavos ("No hay"
 * un plato: api/tenant/orders/[id]/items/unavailable).
 *
 * El cobro vive en la cuenta Stripe del restaurante (`stripeAccount`, la que
 * quedó guardada en orders.stripe_account_id), así que el reembolso se emite
 * ahí y sale del saldo del restaurante. MENIUS no pone plata: si el saldo no
 * alcanza, Stripe se lo cobra al restaurante.
 */
export function refundStripePayment(
  paymentIntentId: string,
  stripeAccount: string,
  opts: { reason: StripeRefundReason; idempotencyKey?: string; metadata?: Record<string, string>; amount?: number },
) {
  return getStripe().refunds.create(
    {
      payment_intent: paymentIntentId,
      reason: opts.reason,
      ...(opts.amount != null ? { amount: opts.amount } : {}),
      // source=menius: el webhook charge.refunded distingue estos reembolsos
      // (MENIUS ya avisó y actualizó el pedido) de los que el dueño hace desde
      // su panel de Stripe (ahí MENIUS tiene que avisar al cliente y al dueño).
      metadata: { ...(opts.metadata ?? {}), [REFUND_SOURCE_KEY]: REFUND_SOURCE_MENIUS },
    },
    {
      stripeAccount,
      ...(opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : {}),
    },
  );
}

/**
 * ¿Este PaymentIntent, en esta cuenta, es de verdad el cobro de este pedido?
 * Obligatorio antes de reembolsar con datos leídos de la fila del pedido
 * (ruta de reembolso, cron): MENIUS pone metadata.order_id en todo PI que crea,
 * y sin este chequeo una fila adulterada podría apuntar al cobro de otro pedido
 * u otro restaurante. Si Stripe no encuentra el PI en esa cuenta, lanza.
 */
export async function paymentBelongsToOrder(paymentIntentId: string, stripeAccount: string, orderId: string): Promise<boolean> {
  const pi = await getStripe().paymentIntents.retrieve(paymentIntentId, {}, { stripeAccount });
  return pi.metadata?.order_id === orderId;
}

/** Stripe responde esto si el cobro ya estaba devuelto: para nosotros es éxito. */
export function isAlreadyRefundedError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 'charge_already_refunded';
}

/**
 * Clave de idempotencia para un reembolso que se puede reintentar: cambia cada
 * hora (UTC). Stripe guarda 24 h la respuesta de una clave, errores incluidos:
 * con una clave fija o por día, un rechazo por saldo se "repetía" desde la
 * caché sin volver a intentarse hasta el día siguiente. Los reembolsos que
 * usan esta clave son totales (sin amount: Stripe devuelve lo que queda, aun
 * después de uno parcial por "No hay"), así que no se pueden duplicar: el
 * segundo da charge_already_refunded (Stripe cuenta también los pendientes).
 */
export function refundRetryKey(prefix: string, paymentIntentId: string, now = new Date()): string {
  return `${prefix}:${paymentIntentId}:${now.toISOString().slice(0, 13)}`;
}

/**
 * ¿Stripe ya intentó devolver este pago y el banco lo rechazó (tarjeta
 * cerrada, perdida, etc.)? Reintentar a la misma tarjeta vuelve a fallar: esos
 * casos los resuelve una persona (el webhook refund.failed avisa por email).
 */
export async function hasFailedRefund(paymentIntentId: string, stripeAccount: string): Promise<boolean> {
  const refunds = await getStripe().refunds.list({ payment_intent: paymentIntentId, limit: 10 }, { stripeAccount });
  return refunds.data.some((r) => r.status === 'failed');
}
