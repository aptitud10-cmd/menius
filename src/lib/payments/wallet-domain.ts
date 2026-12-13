import { getStripe } from '@/lib/stripe';

/**
 * Apple Pay / Google Pay con direct charges: el botón se carga con la cuenta
 * del restaurante (`loadStripe(pk, { stripeAccount })`), y Stripe solo lo
 * muestra si el dominio de la tienda está registrado EN ESA cuenta. Se
 * registra cuando la cuenta queda lista para cobrar (status y webhook de
 * Connect). Idempotente: si ya está, no hace nada.
 */
export async function registerWalletDomain(stripeAccount: string): Promise<void> {
  const domain = new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app').hostname;
  if (domain === 'localhost' || domain === '127.0.0.1') return;
  const stripe = getStripe();
  const existing = await stripe.paymentMethodDomains.list({ domain_name: domain, limit: 1 }, { stripeAccount });
  if (existing.data.length > 0) return;
  await stripe.paymentMethodDomains.create({ domain_name: domain }, { stripeAccount });
}
