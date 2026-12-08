/**
 * Qué versión de la landing ve cada visitante (decisión de Pedro 2026-12-08):
 * por PAÍS, no por idioma. Funciones puras: las usa src/proxy.ts y se prueban sin Next.
 *
 * - `/` (inglés): siempre la versión de EE. UU.
 * - `/es` + región 'us' (EE. UU., Puerto Rico, país fuera del mapa o desconocido)
 *   → es-US: español con cobro con tarjeta y precio en US$. Es la página /es tal cual.
 * - `/es` + otra región → es-intl con el precio de esa región: el proxy REESCRIBE
 *   /es a la ruta interna estática /es/r/<región> (la URL visible sigue siendo /es).
 *
 * País: header `x-vercel-ip-country` (en local no existe → desconocido → 'us').
 * Sin selector de país (Pedro 2026-12-08: que nadie elija un país más barato).
 * La cookie `menius_region` fuerza una región SOLO en desarrollo (la lee el proxy
 * fuera de producción), para revisar las variantes en localhost. Valor: código ISO
 * del país ("MX", "ES") o id de región ("eu", "latam_d").
 */
import { isPriceRegion, regionForCountry, type PriceRegion } from '@/lib/pricing-regions';

export type LandingVariant = 'en' | 'es-us' | 'es-intl';

/** Cookie para forzar una región en desarrollo (en producción se ignora). */
export const LANDING_REGION_COOKIE = 'menius_region';

/** Regiones con página propia en español (todas menos 'us'): /es/r/<región>. */
export const ES_INTL_REGIONS = ['eu', 'uk', 'mx', 'co', 'cl', 'latam', 'latam_d'] as const satisfies readonly PriceRegion[];
export type EsIntlRegion = (typeof ES_INTL_REGIONS)[number];

export function isEsIntlRegion(value: unknown): value is EsIntlRegion {
  return typeof value === 'string' && (ES_INTL_REGIONS as readonly string[]).includes(value);
}

/** Ruta interna (estática, noindex) de la landing en español de una región. */
export function esRegionPath(region: EsIntlRegion): string {
  return `/es/r/${region}`;
}

/** Código ISO alpha-2 válido en mayúsculas, o null. */
export function normalizeCountry(value: string | null | undefined): string | null {
  const v = value?.trim().toUpperCase();
  return v && /^[A-Z]{2}$/.test(v) ? v : null;
}

/** Región que pide la cookie de desarrollo, o null si no hay cookie (o es basura). */
export function regionFromCookie(value: string | null | undefined): PriceRegion | null {
  const v = value?.trim();
  if (!v) return null;
  if (isPriceRegion(v)) return v;
  const country = normalizeCountry(v);
  return country ? regionForCountry(country) : null;
}

export interface LandingVisitor {
  locale: 'en' | 'es';
  /** Header x-vercel-ip-country (null en local). */
  country: string | null | undefined;
  /** Cookie menius_region (solo en desarrollo; en producción el proxy pasa null). */
  regionCookie: string | null | undefined;
}

/** Variante y región de precio para un visitante. */
export function landingVariantFor({ locale, country, regionCookie }: LandingVisitor): { variant: LandingVariant; region: PriceRegion } {
  if (locale === 'en') return { variant: 'en', region: 'us' };
  const region = regionFromCookie(regionCookie) ?? regionForCountry(normalizeCountry(country));
  return { variant: region === 'us' ? 'es-us' : 'es-intl', region };
}

/**
 * A dónde reescribe el proxy un pedido de la landing, o null si no se toca.
 * Solo `/es` exacto: /es/blog, /es/faq, /es/precios y /es/comparar quedan igual.
 */
export function landingRewritePath({ pathname, country, regionCookie }: { pathname: string; country: string | null | undefined; regionCookie: string | null | undefined }): string | null {
  if (pathname !== '/es' && pathname !== '/es/') return null;
  const { region } = landingVariantFor({ locale: 'es', country, regionCookie });
  return isEsIntlRegion(region) ? esRegionPath(region) : null;
}
