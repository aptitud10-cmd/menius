import { getStripe } from '@/lib/stripe';
import { createLogger } from '@/lib/logger';
import type { createAdminClient } from '@/lib/supabase/admin';

const logger = createLogger('payments:sync-refunded');

/**
 * Lo cobrado y lo devuelto según Stripe (el cobro del PaymentIntent, en la
 * cuenta del restaurante). Lanza si Stripe no responde.
 */
export async function readChargeRefund(paymentIntentId: string, stripeAccount: string): Promise<{ orderId: string | null; chargedCents: number; refundedCents: number }> {
  const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] }, { stripeAccount });
  const charge = intent.latest_charge;
  if (!charge || typeof charge === 'string') throw new Error('PaymentIntent without an expanded charge');
  return { orderId: intent.metadata?.order_id ?? null, chargedCents: charge.amount, refundedCents: charge.amount_refunded };
}

/**
 * orders.refunded_amount = lo que Stripe dice que se devolvió (valor absoluto).
 * Para cuando dos caminos lo anotaron a la vez (la RPC de "No hay" suma y el
 * webhook charge.refunded escribe el total de Stripe). Nunca lanza.
 */
export async function syncRefundedFromStripe(
  db: ReturnType<typeof createAdminClient>,
  orderId: string,
  paymentIntentId: string,
  stripeAccount: string,
): Promise<boolean> {
  try {
    const { refundedCents } = await readChargeRefund(paymentIntentId, stripeAccount);
    const { error } = await db.from('orders').update({ refunded_amount: refundedCents / 100 }).eq('id', orderId);
    if (error) {
      logger.error('refunded_amount sync failed', { orderId, error: error.message });
      return false;
    }
    return true;
  } catch (err) {
    logger.error('refunded_amount sync: could not read Stripe', { orderId, error: err instanceof Error ? err.message : String(err) });
    return false;
  }
}
