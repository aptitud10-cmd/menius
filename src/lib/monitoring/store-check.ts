/**
 * ¿Un cliente puede pedir en esta tienda ahora? (cron monitor-stores)
 *
 * - Menú: tiene que responder 2xx. Sale de caché, así que solo no alcanza: con la
 *   base caída se sigue viendo bien.
 * - Checkout: no usa caché y lee la base. Roto responde 200 igual (el error va
 *   dentro de la página), por eso no se mira el código sino que venga el permiso
 *   para pedir (`orderToken`), que solo está si la tienda cargó.
 *
 * No ve fallas del navegador (JavaScript roto): esas llegan a Sentry.
 */
export type StoreCheck = { slug: string; ok: boolean; reason?: string; ms: number };

const TIMEOUT_MS = 8_000;
const HEADERS = { 'User-Agent': 'MeniusMonitor/1.0' };

/** El permiso viaja dentro del HTML con las comillas escapadas: \"orderToken\":\"abc…\" */
export function canOrder(html: string): boolean {
  return /\\?"orderToken\\?":\\?"[0-9a-f]{40}/.test(html);
}

/** 401/403/429 = nos frenó el firewall a nosotros, no es la tienda caída. */
const blocked = (status: number) => status === 401 || status === 403 || status === 429;

export async function checkStore(baseUrl: string, slug: string, fetchFn: typeof fetch = fetch): Promise<StoreCheck> {
  const start = Date.now();
  const get = (path: string) =>
    fetchFn(`${baseUrl}/${slug}${path}`, { headers: HEADERS, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  const done = (reason?: string): StoreCheck => ({ slug, ok: !reason, reason, ms: Date.now() - start });
  try {
    const [menu, checkout] = await Promise.all([
      get('').then(async (r) => { await r.body?.cancel(); return r.status; }),
      get('/checkout').then(async (r) => ({ status: r.status, html: await r.text() })),
    ]);
    if (!blocked(menu) && (menu < 200 || menu >= 300)) return done(`el menú responde error ${menu}`);
    if (blocked(checkout.status)) return done();
    if (checkout.status < 200 || checkout.status >= 300) return done(`el checkout responde error ${checkout.status}`);
    if (!canOrder(checkout.html)) return done('el checkout abre pero no deja pedir');
    return done();
  } catch (err) {
    const timeout = (err as { name?: string } | null)?.name === 'TimeoutError';
    return done(timeout ? `no respondió en ${TIMEOUT_MS / 1000} segundos` : 'no se pudo conectar');
  }
}

/** Revisa todas de a `size`, sin tirar todo de golpe contra el sitio. */
export async function checkStores(baseUrl: string, slugs: string[], fetchFn: typeof fetch = fetch, size = 25): Promise<StoreCheck[]> {
  const out: StoreCheck[] = [];
  for (let i = 0; i < slugs.length; i += size) {
    out.push(...await Promise.all(slugs.slice(i, i + size).map((s) => checkStore(baseUrl, s, fetchFn))));
  }
  return out;
}
