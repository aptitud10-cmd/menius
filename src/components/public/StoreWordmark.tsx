import { A_D, B_DINER, B_TOP } from "@/app/buccaneer-v2/Wordmark";

// El logotipo dibujado de la tienda en lugar de su nombre escrito. Componente
// de servidor: page.tsx lo pasa ya armado a MenuShell, así los trazos (≈14 KB)
// viajan solo en la página de la tienda que lo tiene, no en el JS de todas.
//
// Buccaneer: el letrero del techo (mismos trazos que el sitio, buccaneer-v2),
// en sus colores de noche, que son los que se leen sobre una foto: Neon para
// "Buccaneer" y Paper para "Diner".
const NEON = "#ff5148";
const PAPER = "#faf4e6";
const ROOF = "#c8152a";

/** Portada: el cartel en dos líneas. El nombre real va en el <h1> (sr-only). */
export function StoreWordmarkHero({ wordmark }: { wordmark: "buccaneer" }) {
  if (wordmark !== "buccaneer") return null;
  return (
    <svg
      viewBox="0 0 690.4 219.8"
      aria-hidden="true"
      focusable="false"
      className="block h-auto w-[min(50vw,200px)] lg:w-[220px] xl:w-[260px] lg:[@media(max-height:820px)]:w-[210px] overflow-visible"
      // Sombra corta y oscura: separa los trazos finos de la foto sin glow.
      style={{ filter: "drop-shadow(0 1px 1px rgba(0,0,0,.55)) drop-shadow(0 2px 10px rgba(0,0,0,.45))" }}
    >
      <path fill={NEON} d={B_TOP} />
      <path fill={PAPER} d={B_DINER} />
    </svg>
  );
}

/** Barra de arriba al bajar (fondo blanco): una línea, en el rojo del techo. */
export function StoreWordmarkBar({ wordmark }: { wordmark: "buccaneer" }) {
  if (wordmark !== "buccaneer") return null;
  return (
    <svg
      viewBox="0 0 673 150.6"
      aria-hidden="true"
      focusable="false"
      className="inline-block h-[22px] w-auto align-middle"
    >
      <path fill={ROOF} d={A_D} />
    </svg>
  );
}
