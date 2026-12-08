import { smallVariant } from './image-loader';

/**
 * Whether a product is listed as a compact row instead of a photo card.
 *
 * Some products don't gain anything from a picture: a Pepsi, a Sprite, a bottled
 * beer. The customer already knows what those look like, so the photo carries no
 * information the name doesn't — and an AI-generated stand-in for one carries
 * worse than none. The research is blunt about it: a bad photo depresses orders
 * more than a missing photo does.
 *
 * Two independent triggers, deliberately:
 *   - no image_url  → nothing to show, so showing a grey cutlery icon in a
 *                     full-size card only reads as "the photo failed to load".
 *   - hide_image    → owner keeps the file but doesn't want it on the menu.
 *
 * Every surface that decides between photo and row must call this, or the menu
 * and the cart will disagree about the same product.
 */
export function showsAsRow(product: {
  // Widened past Product's `image_url: string`: the column is nullable in the
  // database, and API routes that select it straight from Postgres hand us the
  // honest `string | null`.
  image_url?: string | null;
  hide_image?: boolean | null;
}): boolean {
  return product.hide_image === true || !product.image_url;
}

/**
 * Splits a category's products into the ones that carry photos and the ones
 * listed as rows, preserving the owner's sort_order within each side.
 *
 * Cards come first and rows follow, because interleaving the two makes the grid
 * ragged: a full-height card next to a one-line row leaves a hole, and the eye
 * reads the hole as a rendering bug. Grouping them also does the thing photos are
 * for — when only the dishes have pictures, the dishes are what stands out.
 */
export function splitByDisplay<T extends { image_url?: string | null; hide_image?: boolean | null }>(
  products: T[],
): { cards: T[]; rows: T[] } {
  const cards: T[] = [];
  const rows: T[] = [];
  for (const p of products) {
    (showsAsRow(p) ? rows : cards).push(p);
  }
  // A lone photo on top of a long list (1 cocktail pictured out of 32) doesn't
  // read as a highlight: it reads as a card that wandered in, with two thirds of
  // its row left empty. Below MIN_PHOTO_SHARE the whole category is a list —
  // the product sheet still shows the photo when it's opened.
  if (cards.length > 0 && cards.length < products.length * MIN_PHOTO_SHARE) {
    return { cards: [], rows: [...products] };
  }
  return { cards, rows };
}

/** Share of a category that needs a photo before photo cards are worth showing. */
export const MIN_PHOTO_SHARE = 0.2;

/**
 * Fotito de un ítem del carrito/checkout. Primero la foto de la opción elegida (la sopa
 * según el tamaño: Cup / Bowl / Extra Large Bowl, Pedro 2026-11-22); si no hay, la del plato
 * cuando el menú la muestra; si tampoco, null (el ícono de ProductGlyph).
 * `option`: las fotos de opción son WebP chicas ya listas: van sin optimizador. La foto
 * Deluxe de las burgers (2026-12-08) es una foto grande de 3 tamaños: va la chica (-sm.webp).
 */
export function cartItemImage(item: {
  product: { image_url?: string | null; hide_image?: boolean | null };
  modifierSelections?: ReadonlyArray<{ selectedOptions: ReadonlyArray<{ image_url?: string | null }> }>;
}): { src: string; option: boolean } | null {
  for (const sel of item.modifierSelections ?? []) {
    for (const o of sel.selectedOptions) if (o.image_url) return { src: smallVariant(o.image_url), option: true };
  }
  return showsAsRow(item.product) ? null : { src: item.product.image_url as string, option: false };
}
