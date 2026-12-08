import {
  REGION_PRICES,
  isRegionBillable,
  regionForCountry,
  regionForStripePrice,
  regionStripePriceId,
  type PriceInterval,
  type PriceRegion,
} from '@/lib/pricing-regions';
import { SUPPORT_CONTACT } from '@/lib/support-contact';

/**
 * Elegir el Price de Stripe de Pro para un restaurante (checkout y cambio de
 * intervalo). Regla: país del restaurante (`restaurants.country_code`), nunca la IP.
 * Si la región no es 'us' y sus Prices no están cargados, NO se cae a USD 149:
 * el que llama responde un error claro.
 */

export type BillingLocale = 'es' | 'en';

export function billingLocale(restaurantLocale: string | null | undefined): BillingLocale {
  return restaurantLocale === 'en' ? 'en' : 'es';
}

export type ProPriceResolution =
  | { ok: true; region: PriceRegion; priceId: string }
  | { ok: false; region: PriceRegion; reason: 'region_not_configured' | 'price_not_configured' };

/** Price de Pro de una región, sin caer a otra región si falta. */
export function resolveProPriceForRegion(region: PriceRegion, interval: PriceInterval): ProPriceResolution {
  if (region !== 'us' && !isRegionBillable(region)) {
    return { ok: false, region, reason: 'region_not_configured' };
  }
  const priceId = regionStripePriceId(region, interval);
  if (!priceId) return { ok: false, region, reason: 'price_not_configured' };
  return { ok: true, region, priceId };
}

/** Price de Pro para el país del restaurante (alta de suscripción). */
export function resolveProPrice(countryCode: string | null | undefined, interval: PriceInterval): ProPriceResolution {
  return resolveProPriceForRegion(regionForCountry(countryCode), interval);
}

/**
 * Cambio de intervalo con suscripción viva: se queda en la región del Price
 * actual (misma moneda; cambiar el país del restaurante no cambia el precio solo,
 * y Stripe no deja pasar un Customer a otra moneda). Si el Price actual no es de
 * Pro (legacy), usa el país del restaurante.
 */
export function resolveProPriceForChange(
  currentPriceId: string | null | undefined,
  countryCode: string | null | undefined,
  interval: PriceInterval,
): ProPriceResolution {
  const current = regionForStripePrice(currentPriceId);
  return resolveProPriceForRegion(current?.region ?? regionForCountry(countryCode), interval);
}

export function regionNotActiveMessage(locale: BillingLocale): string {
  return locale === 'en'
    ? `The MENIUS price for your country isn't active yet, so we can't charge your card. Email us at ${SUPPORT_CONTACT.email} and we'll set up your plan.`
    : `El precio de MENIUS para tu país todavía no está activo, así que no podemos cobrarte. Escríbenos a ${SUPPORT_CONTACT.email} y activamos tu plan.`;
}

/** Regiones de Latinoamérica: ahí muchos bancos rechazan con débito el cobro mensual de una empresa extranjera. */
const LATAM_REGIONS: ReadonlySet<PriceRegion> = new Set(['mx', 'co', 'cl', 'latam', 'latam_d']);

/**
 * Aviso sobre el botón de pago del Checkout de Stripe (custom_text.submit), solo en
 * Latinoamérica: con débito el primer pago suele pasar y los mensuales siguientes
 * se rechazan. null fuera de LatAm (en EE. UU. y Europa el débito funciona bien).
 */
export function checkoutCardHint(region: PriceRegion, locale: BillingLocale): string | null {
  if (!LATAM_REGIONS.has(region)) return null;
  return locale === 'en'
    ? 'We recommend paying with a credit card: some banks decline monthly charges from abroad on debit cards.'
    : 'Te recomendamos pagar con tarjeta de crédito: algunos bancos rechazan con tarjeta de débito los cobros mensuales del exterior.';
}

export function priceNotConfiguredMessage(locale: BillingLocale): string {
  return locale === 'en' ? 'Price not configured for this plan' : 'Precio no configurado para este plan';
}

/**
 * Stripe ata un Customer a la moneda de su primera suscripción: un Customer que
 * pagó en USD no puede pasar a un Price en MXN ("You cannot combine currencies on
 * a single customer…"). Se reconoce para responder algo claro en vez de un 500.
 */
export function isCurrencyLockError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const type = (err as { type?: unknown }).type;
  const isInvalidRequest = type === 'StripeInvalidRequestError' || type === 'invalid_request_error';
  return isInvalidRequest && /currenc/i.test(err.message);
}

export function currencyLockMessage(locale: BillingLocale, region: PriceRegion): string {
  const currency = REGION_PRICES[region].currency;
  return locale === 'en'
    ? `Your billing account already has charges in another currency, and Stripe doesn't allow switching it to ${currency}. Email us at ${SUPPORT_CONTACT.email} and we'll sort it out.`
    : `Tu cuenta de cobro ya tiene pagos en otra moneda y Stripe no permite cambiarla a ${currency}. Escríbenos a ${SUPPORT_CONTACT.email} y lo resolvemos.`;
}

/**
 * Lo que el panel de Facturación necesita para mostrar el precio (el cliente no
 * ve las variables de entorno de Stripe). Se arma en el servidor.
 */
export interface BillingPriceInfo {
  region: PriceRegion;
  currency: (typeof REGION_PRICES)[PriceRegion]['currency'];
  monthly: number;
  annual: number;
  /** Intervalo de la suscripción actual, si su Price es de Pro. */
  interval: PriceInterval | null;
  taxNote: { es: string; en: string } | null;
}

/** Región del Price actual si es de Pro; si no, la del país del restaurante. */
export function billingPriceInfo(currentPriceId: string | null | undefined, countryCode: string | null | undefined): BillingPriceInfo {
  const current = regionForStripePrice(currentPriceId);
  const region = current?.region ?? regionForCountry(countryCode);
  const p = REGION_PRICES[region];
  return {
    region,
    currency: p.currency,
    monthly: p.monthly,
    annual: p.annual,
    interval: current?.interval ?? null,
    taxNote: p.taxNote,
  };
}
