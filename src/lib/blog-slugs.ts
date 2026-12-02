/**
 * Direcciones del blog y de las preguntas frecuentes por idioma (2026-12-02).
 *
 * Inglés (mercado principal) sin prefijo: /faq, /blog, /blog/<slug-en>.
 * Español con /es: /es/faq, /es/blog, /es/blog/<slug-es>.
 * Antes era una sola URL que cambiaba de idioma por cookie: Google veía solo el
 * inglés (no manda cookie) con URLs en español, y la versión en español nunca
 * se indexaba.
 *
 * El slug "de verdad" de cada artículo (el id en blog-data.ts) es el español,
 * que ya estaba publicado. Este archivo es chico a propósito: lo importa el
 * proxy (middleware), que no debe cargar los 3.000+ líneas de blog-data.ts.
 */

export type SiteLocale = 'en' | 'es';

/** slug en español (blog-data) → slug en inglés. Solo los artículos publicados. */
export const BLOG_EN_SLUGS: Readonly<Record<string, string>> = {
  'beneficios-codigos-qr-restaurantes': 'qr-codes-for-restaurants',
  'aumentar-ventas-menu-digital': 'increase-restaurant-sales-digital-menu',
  'errores-digitalizar-restaurante': 'restaurant-digital-mistakes',
  'reducir-costos-restaurante-tecnologia': 'reduce-restaurant-costs-technology',
  'tendencias-restaurantes-2026': 'restaurant-trends-2026',
  'restaurantes-abandonan-apps-delivery': 'restaurants-leaving-delivery-apps',
  'cocina-kds-pedidos-tiempo-real': 'kitchen-display-system-kds',
  'fotos-comida-celular-restaurante': 'food-photos-with-your-phone',
  'checklist-apertura-restaurante-digital': 'restaurant-opening-checklist',
  'app-repartidor-offline-delivery-restaurante': 'offline-delivery-driver-app',
  'boton-pedir-perfil-google': 'google-business-profile-order-button',
};

const ES_BY_EN: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(BLOG_EN_SLUGS).map(([es, en]) => [en, es]),
);

/** Slug en inglés de un artículo (cae al español si no tiene). */
export function enSlugOf(esSlug: string): string {
  return BLOG_EN_SLUGS[esSlug] ?? esSlug;
}

/** Slug en español (el id) a partir del inglés; undefined si no es uno. */
export function esSlugFromEn(enSlug: string): string | undefined {
  return ES_BY_EN[enSlug];
}

/** ¿Es el slug en español de un artículo que tiene versión en inglés? */
export function hasEnSlug(esSlug: string): boolean {
  return esSlug in BLOG_EN_SLUGS;
}

export function blogIndexPath(locale: SiteLocale): string {
  return locale === 'es' ? '/es/blog' : '/blog';
}

export function blogPostPath(locale: SiteLocale, esSlug: string): string {
  return locale === 'es' ? `/es/blog/${esSlug}` : `/blog/${enSlugOf(esSlug)}`;
}

export function faqPath(locale: SiteLocale): string {
  return locale === 'es' ? '/es/faq' : '/faq';
}

/** Precios: /pricing (inglés) y /es/precios. */
export function pricingPath(locale: SiteLocale): string {
  return locale === 'es' ? '/es/precios' : '/pricing';
}

/** Comparativas (2026-12-02): una por competidor de pedidos directos. */
export const COMPARE_SLUGS = ['owner-com', 'chownow'] as const;
export type CompareSlug = (typeof COMPARE_SLUGS)[number];

export function comparePath(locale: SiteLocale, slug: CompareSlug): string {
  return locale === 'es' ? `/es/comparar/${slug}` : `/compare/${slug}`;
}

/**
 * La misma página en español para quien eligió español (cookie). Solo FAQ,
 * blog, precios y comparativas; null si la ruta no es una de esas. Lo usa el proxy.
 */
export function spanishPathFor(pathname: string): string | null {
  if (pathname === '/faq') return '/es/faq';
  if (pathname === '/blog') return '/es/blog';
  if (pathname === '/pricing') return '/es/precios';
  const c = /^\/compare\/([^/]+)$/.exec(pathname);
  if (c && (COMPARE_SLUGS as readonly string[]).includes(c[1])) return `/es/comparar/${c[1]}`;
  const m = /^\/blog\/([^/]+)$/.exec(pathname);
  if (m) return `/es/blog/${esSlugFromEn(m[1]) ?? m[1]}`;
  return null;
}
