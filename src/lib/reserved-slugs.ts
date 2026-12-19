/**
 * Slugs que un restaurante NO puede usar: cada uno es una ruta del sitio
 * (menius.app/blog, /es, /login…) que le taparía la tienda, porque las rutas
 * estáticas de src/app ganan sobre [slug].
 *
 * Un test (reserved-slugs.test.ts) compara esta lista con las carpetas reales de
 * src/app: si agregas una ruta nueva y no la reservas acá, falla.
 * Se valida en el servidor (alta de restaurante y de sucursal) y en el chequeo
 * en vivo del formulario (/api/public/slug-check).
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  // Rutas de la app (src/app y sus grupos)
  'accessibility', 'admin', 'ai-fotos', 'api', 'app', 'auth', 'blog', 'buccaneer-v2', 'changelog',
  'compare', 'connect', 'cookies', 'counter', 'demo', 'driver', 'es', 'faq', 'fonts', 'forgot-password', 'kds',
  'link', 'login', 'offline', 'onboarding', 'preview-counter', 'preview-kds', 'preview-tracker', 'pricing',
  'privacy', 'r', 'reset-password', 'sentry-tunnel', 'setup-profesional', 'signup', 'start', 'status', 'support', 'terms',
  // Archivos y carpetas especiales en la raíz
  '.well-known', 'apple-icon', 'email', 'icon', 'icons', 'images', 'landing', 'manifest', 'monitoring',
  'opengraph-image', 'robots', 'seed', 'sitemap', 'sounds',
  // Idiomas y nombres de la marca o genéricos
  'en', 'help', 'mail', 'menius', 'test', 'www',
]);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug.trim().toLowerCase());
}
