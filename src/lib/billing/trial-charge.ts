import { getPlanByStripePrice, getIntervalByStripePrice } from '@/lib/plans';
import { formatRegionAmount, intervalSuffix, regionForStripePrice, regionPriceLabel } from '@/lib/pricing-regions';

/**
 * Fecha y monto del primer cobro para quien se suscribió durante la prueba
 * (Stripe deja la suscripción en trialing y cobra solo al terminar).
 * El monto sale del Price real (con su moneda e impuestos: "MXN 1490/mes + IVA").
 */
export function trialChargeNotice(
  trialEndIso: string,
  stripePriceId: string | null,
  en: boolean,
  timezone?: string | null,
): { chargeDateLabel: string; amountLabel: string } {
  const locale = en ? 'en' : 'es';
  const regional = regionForStripePrice(stripePriceId);
  let amountLabel: string;
  if (regional) {
    amountLabel = regionPriceLabel(regional.region, regional.interval, locale);
  } else {
    // Starter/Business legacy: siempre fueron en USD.
    const plan = stripePriceId ? getPlanByStripePrice(stripePriceId) : null;
    const interval = stripePriceId ? getIntervalByStripePrice(stripePriceId) : 'monthly';
    const price = plan ? plan.price[interval] : null;
    amountLabel = price
      ? `${formatRegionAmount(price, 'USD', locale)}${intervalSuffix(interval, locale)}`
      : (en ? 'your Pro plan' : 'tu plan Pro');
  }
  const opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
  const dateLocale = en ? 'en-US' : 'es-MX';
  let chargeDateLabel: string;
  try {
    chargeDateLabel = new Date(trialEndIso).toLocaleDateString(dateLocale, { ...opts, ...(timezone ? { timeZone: timezone } : {}) });
  } catch {
    chargeDateLabel = new Date(trialEndIso).toLocaleDateString(dateLocale, opts);
  }
  return { chargeDateLabel, amountLabel };
}
