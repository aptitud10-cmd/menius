/**
 * Nombres de las variables de entorno con los IDs de Price de Stripe del plan Pro
 * por región, y su lectura. SIN imports a propósito: lo usan `plans.ts` (para que
 * `getPlanByStripePrice` reconozca los Prices regionales) y `pricing-regions.ts`
 * (que importa PLANS). Si plans.ts importara pricing-regions habría un ciclo que
 * rompe al cargar el módulo.
 */

export const PRICE_REGIONS = ['us', 'eu', 'uk', 'mx', 'co', 'cl', 'latam', 'latam_d'] as const;
export type PriceRegion = (typeof PRICE_REGIONS)[number];
export type PriceInterval = 'monthly' | 'annual';

/** Variables de entorno con el ID de Price de Stripe. 'us' usa las de siempre. */
export function regionPriceEnvName(region: PriceRegion, interval: PriceInterval): string {
  const suffix = interval === 'monthly' ? 'MONTHLY' : 'ANNUAL';
  return region === 'us' ? `STRIPE_PRICE_PRO_${suffix}` : `STRIPE_PRICE_PRO_${region.toUpperCase()}_${suffix}`;
}

/** ID de Price leído del entorno, o '' si falta. Solo servidor (no son NEXT_PUBLIC_). */
export function readRegionPriceEnv(region: PriceRegion, interval: PriceInterval): string {
  return (process.env[regionPriceEnvName(region, interval)] ?? '').trim();
}

/**
 * Región e intervalo de un ID de Price regional (todas menos 'us', que vive en
 * PLANS.pro.stripePriceId), o null si no es uno de ellos. Lee el entorno en cada
 * llamada, así los tests pueden cambiar las variables sin recargar el módulo.
 */
export function findRegionalPrice(priceId: string): { region: PriceRegion; interval: PriceInterval } | null {
  if (!priceId) return null;
  for (const region of PRICE_REGIONS) {
    if (region === 'us') continue;
    for (const interval of ['monthly', 'annual'] as const) {
      if (readRegionPriceEnv(region, interval) === priceId) return { region, interval };
    }
  }
  return null;
}

/** Los 14 nombres de variables regionales (sin las de 'us'), para health checks y docs. */
export function regionalPriceEnvNames(): string[] {
  return PRICE_REGIONS.filter((r) => r !== 'us').flatMap((r) => [
    regionPriceEnvName(r, 'monthly'),
    regionPriceEnvName(r, 'annual'),
  ]);
}
