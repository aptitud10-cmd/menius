import localFont from "next/font/local";
import { storeThemeVars } from "@/lib/store-theme";
import type { StoreOverrides } from "@/lib/store-overrides";

// Besley, la serif de rótulo del sitio de Buccaneer (buccaneer-v2). Sin
// precarga: la página [slug] es de TODAS las tiendas y solo una la usa; con
// display swap los títulos aparecen en Georgia y cambian al llegar (19 KB).
const besley = localFont({
  src: [{ path: "../../app/fonts/besley-latin-600.woff2", weight: "600", style: "normal" }],
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

/**
 * Identidad propia de la tienda: el color del restaurante (brand_color) y, si
 * la tienda lo tiene en store-overrides, su tipografía. Una regla :root que
 * pisa los tokens de globals.css; sin color ni fuente no imprime nada y la
 * tienda queda como siempre.
 */
export function StoreTheme({
  brandColor,
  brand,
}: {
  brandColor?: string | null;
  brand?: StoreOverrides["brand"];
}) {
  const vars: Record<string, string> = { ...(storeThemeVars(brandColor, brand?.stateColor) ?? {}) };
  let extra = "";
  if (brand?.menuFont === "besley") {
    vars["--font-menu"] = `${besley.style.fontFamily}, Georgia, "Times New Roman", serif`;
    // Instrument Serif tiene un solo peso (400); Besley se dibuja en 600.
    extra = ".font-menu{font-weight:600;letter-spacing:-0.012em}";
  }
  const entries = Object.entries(vars);
  if (!entries.length) return null;
  const css = `:root{${entries.map(([k, v]) => `${k}:${v}`).join(";")}}${extra}`;
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
