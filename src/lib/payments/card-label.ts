/**
 * "Visa •••• 4242 · Apple Pay" para el recibo del cliente, leído del cobro en
 * Stripe (direct charge en la cuenta del restaurante). No se guarda en la base.
 * Nunca lanza: sin dato, el recibo dice "Pagado en línea" como antes.
 *
 * Columnas verificadas en supabase/schema.sql: orders.payment_intent_id,
 * orders.stripe_account_id.
 */
import { getStripe } from '@/lib/stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';

const logger = createLogger('payments:card-label');

const BRANDS: Record<string, string> = {
  visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover',
  diners: 'Diners Club', jcb: 'JCB', unionpay: 'UnionPay',
};
const WALLETS: Record<string, string> = {
  apple_pay: 'Apple Pay', google_pay: 'Google Pay', samsung_pay: 'Samsung Pay', link: 'Link',
};

export function formatCardLabel(d: { brand?: string | null; last4?: string | null; wallet?: string | null }): string | null {
  const brand = d.brand ? (BRANDS[d.brand] ?? d.brand.charAt(0).toUpperCase() + d.brand.slice(1)) : null;
  const last4 = d.last4 && /^\d{4}$/.test(d.last4) ? d.last4 : null;
  const wallet = d.wallet ? WALLETS[d.wallet] ?? null : null;
  const card = brand && last4 ? `${brand} •••• ${last4}` : brand;
  if (!card) return wallet;
  return wallet ? `${card} · ${wallet}` : card;
}

export async function readCardLabel(orderId: string): Promise<string | null> {
  try {
    const { data } = await createAdminClient()
      .from('orders')
      .select('payment_intent_id, stripe_account_id')
      .eq('id', orderId)
      .maybeSingle();
    const pi = (data?.payment_intent_id as string | null) ?? '';
    const account = (data?.stripe_account_id as string | null) ?? '';
    if (!pi.startsWith('pi_') || !account) return null;
    const intent = await getStripe().paymentIntents.retrieve(pi, { expand: ['latest_charge'] }, { stripeAccount: account });
    const charge = intent.latest_charge;
    if (!charge || typeof charge === 'string') return null;
    const pm = charge.payment_method_details;
    if (pm?.card) return formatCardLabel({ brand: pm.card.brand, last4: pm.card.last4, wallet: pm.card.wallet?.type ?? null });
    if (pm?.type === 'link') return 'Link';
    return null;
  } catch (err) {
    logger.warn('card label unavailable', { orderId, error: err instanceof Error ? err.message : String(err) });
    return null;
  }
}
