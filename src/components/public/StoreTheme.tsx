import { storePaletteHex, storeThemeCss } from "@/lib/store-theme";

/**
 * Color de la tienda elegido por el dueño (lib/store-theme, STORE_PALETTES):
 * una regla :root que pisa los tokens de globals.css. Con el verde de MENIUS
 * (o sin elección) no imprime nada y la tienda queda como siempre.
 */
export function StoreTheme({ palette }: { palette?: string | null }) {
  const css = storeThemeCss(storePaletteHex(palette));
  if (!css) return null;
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
