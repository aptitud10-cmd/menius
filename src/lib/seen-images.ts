/**
 * Fotos del menú que ya se mostraron en esta pestaña. Las tarjetas arrancan
 * con la foto oculta y la funden al cargar; al rearmarse la lista (tocar una
 * categoría, volver de la ficha) cada tarjeta nueva volvía a fundir una foto
 * que ya estaba en pantalla un instante antes → destellos (Pedro 2026-12-14).
 * Con esto una foto ya vista aparece directo.
 */
const seen = new Set<string>();

export function wasImageSeen(src: string | null | undefined): boolean {
  return !!src && seen.has(src);
}

export function markImageSeen(src: string | null | undefined): void {
  if (src) seen.add(src);
}
