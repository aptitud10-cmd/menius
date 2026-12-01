import localFont from 'next/font/local';

/*
 * IBM Plex Mono (OFL-1.1, ver fonts/OFL-ibm-plex-mono.txt): la letra de los
 * tickets y recibos de la landing v3. Son los mismos archivos que cargaba la
 * maqueta aprobada (v10/concepto/D1-comanda), así que se dibuja igual.
 * Inter, Instrument Serif (normal y cursiva) y Archivo Black ya vienen del
 * layout raíz y de landing-v2/fonts.ts.
 */
export const lv3Mono = localFont({
  src: [
    { path: './fonts/ibm-plex-mono-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/ibm-plex-mono-500.woff2', weight: '500', style: 'normal' },
    { path: './fonts/ibm-plex-mono-600.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-lv3-mono',
  display: 'swap',
  preload: false,
  // Lo que Plex no tiene (≈, por ejemplo) sale del monoespaciado del sistema,
  // como en la maqueta; el respaldo ajustado de next/font es Arial.
  adjustFontFallback: false,
  fallback: ['ui-monospace', 'monospace'],
});
