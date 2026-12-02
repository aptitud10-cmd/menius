/**
 * La carta completa en texto, dentro de <noscript>, para catálogos grandes.
 *
 * En un catálogo grande (más de 80 platos o más de 12 categorías) el menú abre
 * en "Popular" y el resto aparece al tocar una categoría. Quien lee el HTML sin
 * ejecutar JavaScript (varios lectores de las IA) solo veía esos ~10 platos. El
 * JSON-LD ya trae todos con su precio, pero muchos lectores descartan los
 * <script> al sacar el texto. Esto les da la carta entera como texto normal.
 *
 * Es el mismo contenido que el cliente ve con JavaScript (no es texto escondido
 * solo para buscadores), y con JavaScript activo el navegador no lo dibuja.
 */

type Cat = { id: string; name: string };
type Item = { category_id: string; name: string; description?: string | null; price?: number | null };

export const LARGE_CATALOG_PRODUCTS = 80;
export const LARGE_CATALOG_CATEGORIES = 12;

/** El mismo corte que MenuShell (`isLargeCatalog`). */
export function isLargeCatalog(productCount: number, categoryCount: number): boolean {
  return productCount > LARGE_CATALOG_PRODUCTS || categoryCount > LARGE_CATALOG_CATEGORIES;
}

export function MenuNoscript({
  restaurantName,
  currency,
  locale,
  categories,
  products,
}: {
  restaurantName: string;
  currency: string;
  locale: string;
  categories: Cat[];
  products: Item[];
}) {
  const byCat = new Map<string, Item[]>();
  for (const p of products) {
    const list = byCat.get(p.category_id);
    if (list) list.push(p);
    else byCat.set(p.category_id, [p]);
  }
  const sections = categories
    .map((c) => ({ cat: c, items: byCat.get(c.id) ?? [] }))
    .filter((s) => s.items.length > 0);
  if (sections.length === 0) return null;

  let fmt: Intl.NumberFormat;
  try {
    fmt = new Intl.NumberFormat(locale === 'es' ? 'es-US' : 'en-US', { style: 'currency', currency });
  } catch {
    fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  }

  return (
    <noscript>
      <section lang={locale} aria-label={locale === 'es' ? `Menú de ${restaurantName}` : `${restaurantName} menu`}>
        <h1>{locale === 'es' ? `Menú de ${restaurantName}` : `${restaurantName} menu`}</h1>
        {sections.map(({ cat, items }) => (
          <section key={cat.id}>
            <h2>{cat.name}</h2>
            <ul>
              {items.map((p, i) => (
                <li key={i}>
                  <strong>{p.name}</strong>
                  {typeof p.price === 'number' && p.price > 0 ? ` — ${fmt.format(p.price)}` : ''}
                  {p.description?.trim() ? <> — {p.description.trim()}</> : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
    </noscript>
  );
}
