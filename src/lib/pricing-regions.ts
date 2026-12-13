/**
 * Precio del plan Pro por país: la ÚNICA fuente (decisión de Pedro 2026-12-08,
 * informe en .specify/docs/landing-copy-2026-12/precios-por-pais.md).
 *
 * - El cobro elige el precio por el país del RESTAURANTE (`restaurants.country_code`),
 *   nunca por la IP. La landing usa la IP solo para mostrar el precio que le va a tocar.
 * - País fuera del mapa (CA, AU, BR, VE, desconocido…) → región 'us' (USD 149), igual
 *   que antes de este cambio. Brasil y Venezuela todavía no se abren (ver informe).
 * - Montos en unidades mayores (CLP y COP sin centavos). El anual vale 10 meses.
 * - Los IDs de Price de Stripe viven en variables de entorno; si falta alguno, esa
 *   región todavía no se puede cobrar (`isRegionBillable`).
 */
import { PLANS } from '@/lib/plans';
import {
  findRegionalPrice,
  readRegionPriceEnv,
  regionPriceEnvName,
  type PriceInterval,
  type PriceRegion,
} from '@/lib/stripe-price-env';

// El tipo de región y los nombres de las variables viven en stripe-price-env.ts
// (sin imports) para que plans.ts los use sin ciclo. Se re-exportan acá.
export type { PriceRegion, PriceInterval };
export { regionPriceEnvName };

export interface RegionPrice {
  region: PriceRegion;
  /** Nivel del informe: A (EE. UU.), B (Europa), C (LatAm media), D (LatAm baja). */
  tier: 'A' | 'B' | 'C' | 'D';
  /** ISO 4217 de cobro en Stripe. */
  currency: 'USD' | 'EUR' | 'GBP' | 'MXN' | 'COP' | 'CLP';
  monthly: number;
  annual: number;
  /** Texto de impuestos junto al precio; null = no se agrega nada. */
  taxNote: { es: string; en: string } | null;
}

export const REGION_PRICES: Record<PriceRegion, RegionPrice> = {
  us:      { region: 'us',      tier: 'A', currency: 'USD', monthly: PLANS.pro.price.monthly, annual: PLANS.pro.price.annual, taxNote: { es: '+ impuestos si corresponden', en: '+ tax where applicable' } },
  eu:      { region: 'eu',      tier: 'B', currency: 'EUR', monthly: 99,     annual: 990,     taxNote: { es: '+ IVA', en: '+ VAT' } },
  uk:      { region: 'uk',      tier: 'B', currency: 'GBP', monthly: 89,     annual: 890,     taxNote: { es: '+ IVA', en: '+ VAT' } },
  mx:      { region: 'mx',      tier: 'C', currency: 'MXN', monthly: 1490,   annual: 14900,   taxNote: { es: '+ IVA', en: '+ VAT' } },
  co:      { region: 'co',      tier: 'C', currency: 'COP', monthly: 279000, annual: 2790000, taxNote: { es: '+ IVA si corresponde', en: '+ VAT if applicable' } },
  cl:      { region: 'cl',      tier: 'C', currency: 'CLP', monthly: 74990,  annual: 749900,  taxNote: { es: '+ IVA si corresponde', en: '+ VAT if applicable' } },
  latam:   { region: 'latam',   tier: 'C', currency: 'USD', monthly: 79,     annual: 790,     taxNote: null },
  latam_d: { region: 'latam_d', tier: 'D', currency: 'USD', monthly: 49,     annual: 490,     taxNote: null },
};

const EU_COUNTRIES = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
] as const;

const COUNTRY_TO_REGION: Record<string, PriceRegion> = {
  US: 'us', PR: 'us',
  ...Object.fromEntries(EU_COUNTRIES.map((c) => [c, 'eu' as const])),
  GB: 'uk',
  MX: 'mx', CO: 'co', CL: 'cl',
  PE: 'latam', UY: 'latam', CR: 'latam', PA: 'latam', DO: 'latam',
  AR: 'latam_d', EC: 'latam_d', BO: 'latam_d', PY: 'latam_d',
  GT: 'latam_d', SV: 'latam_d', HN: 'latam_d', NI: 'latam_d',
};

/** País ISO alpha-2 (restaurante o visitante) → región de precio. Desconocido → 'us'. */
export function regionForCountry(countryCode: string | null | undefined): PriceRegion {
  if (!countryCode) return 'us';
  return COUNTRY_TO_REGION[countryCode.trim().toUpperCase()] ?? 'us';
}

export function isPriceRegion(value: unknown): value is PriceRegion {
  return typeof value === 'string' && value in REGION_PRICES;
}

/** ID de Price de Stripe de la región, o '' si todavía no está configurado. Solo servidor. */
export function regionStripePriceId(region: PriceRegion, interval: 'monthly' | 'annual'): string {
  if (region === 'us') return PLANS.pro.stripePriceId[interval];
  return readRegionPriceEnv(region, interval);
}

/**
 * Región e intervalo de un ID de Price de Pro (incluido el de USD 149 de 'us'),
 * o null si no es de Pro (Starter/Business legacy, desconocido). Solo servidor.
 */
export function regionForStripePrice(priceId: string | null | undefined): { region: PriceRegion; interval: PriceInterval } | null {
  if (!priceId) return null;
  if (PLANS.pro.stripePriceId.monthly === priceId) return { region: 'us', interval: 'monthly' };
  if (PLANS.pro.stripePriceId.annual === priceId) return { region: 'us', interval: 'annual' };
  return findRegionalPrice(priceId);
}

/** Niveles C y D: los que conviene vigilar contra el arbitraje (restaurante de EE. UU. que se declara de LatAm). */
export function isDiscountedRegion(region: PriceRegion): boolean {
  const tier = REGION_PRICES[region].tier;
  return tier === 'C' || tier === 'D';
}

/** Monedas sin decimales en Stripe que usamos: el unit_amount va en unidades mayores. */
const STRIPE_ZERO_DECIMAL: ReadonlySet<RegionPrice['currency']> = new Set(['CLP']);

/** unit_amount esperado en Stripe para un monto de la tabla (CLP sin ×100; el resto en centavos). */
export function stripeUnitAmount(amount: number, currency: RegionPrice['currency']): number {
  return STRIPE_ZERO_DECIMAL.has(currency) ? amount : Math.round(amount * 100);
}

/** Todos los IDs de Price regionales configurados (sin 'us'), para reconocerlos en el webhook. */
export function allRegionalStripePriceIds(): { priceId: string; region: PriceRegion; interval: 'monthly' | 'annual' }[] {
  const out: { priceId: string; region: PriceRegion; interval: 'monthly' | 'annual' }[] = [];
  for (const region of Object.keys(REGION_PRICES) as PriceRegion[]) {
    if (region === 'us') continue;
    for (const interval of ['monthly', 'annual'] as const) {
      const priceId = regionStripePriceId(region, interval);
      if (priceId) out.push({ priceId, region, interval });
    }
  }
  return out;
}

/** La región se puede cobrar si tiene los dos Prices (mensual y anual) configurados. */
export function isRegionBillable(region: PriceRegion): boolean {
  return Boolean(regionStripePriceId(region, 'monthly') && regionStripePriceId(region, 'annual'));
}

/**
 * Monto para mostrar. Español: siempre con el código de moneda ("US$149",
 * "MXN 1490", "99 €"), nunca "$" a secas. En español, sin separador de miles en montos de 4
 * cifras, por la misma razón que el copy (1,490 se lee 1,49 en España).
 */
export function formatRegionAmount(amount: number, currency: RegionPrice['currency'], locale: 'es' | 'en'): string {
  const n = locale === 'en' ? amount.toLocaleString('en-US') : amount >= 10000 ? amount.toLocaleString('es-CO') : String(amount);
  switch (currency) {
    case 'USD': return locale === 'es' ? `US$${n}` : `$${n}`;
    case 'EUR': return `${n} €`;
    case 'GBP': return `£${n}`;
    default: return `${currency} ${n}`;
  }
}

/** "/mes", "/año", "/mo", "/yr". */
export function intervalSuffix(interval: PriceInterval, locale: 'es' | 'en'): string {
  if (interval === 'annual') return locale === 'es' ? '/año' : '/yr';
  return locale === 'es' ? '/mes' : '/mo';
}

/** Texto de impuestos con espacio delante (" + IVA"), o '' si la región no lleva. */
export function regionTaxSuffix(region: PriceRegion, locale: 'es' | 'en'): string {
  const note = REGION_PRICES[region].taxNote;
  return note ? ` ${note[locale]}` : '';
}

/** Precio completo de Pro en la región: "MXN 1490/mes + IVA", "US$149/mes", "£890/yr + VAT". */
export function regionPriceLabel(region: PriceRegion, interval: PriceInterval, locale: 'es' | 'en'): string {
  const p = REGION_PRICES[region];
  return `${formatRegionAmount(p[interval], p.currency, locale)}${intervalSuffix(interval, locale)}${regionTaxSuffix(region, locale)}`;
}

/** Mensual y anual juntos, para los emails: "US$149/mes o US$1490/año", "99 €/mo or 990 €/yr + VAT". */
export function regionPlanPriceLine(region: PriceRegion, locale: 'es' | 'en'): string {
  const p = REGION_PRICES[region];
  const m = `${formatRegionAmount(p.monthly, p.currency, locale)}${intervalSuffix('monthly', locale)}`;
  const a = `${formatRegionAmount(p.annual, p.currency, locale)}${intervalSuffix('annual', locale)}`;
  return `${m} ${locale === 'es' ? 'o' : 'or'} ${a}${regionTaxSuffix(region, locale)}`;
}
