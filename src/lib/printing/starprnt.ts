/**
 * Ticket PNG 1-bit → comandos StarPRNT (media type `application/vnd.star.starprnt`).
 *
 * Por qué (Sprint 5, CA-9, 2026-12-02): la mC-Print3 tarda ~25-30 s en procesar
 * por dentro un PNG de 576×2322 antes de imprimir. El mismo ticket mandado como
 * comandos StarPRNT por el puerto 9100 salió en 1-2 s, idéntico en papel.
 *
 * Formato probado en la mC-Print3 de Buccaneer (fw 3.81), tomado de
 * node-thermal-printer 4.6.1 (lib/types/star.js, printImageBuffer):
 *   ESC @                 inicializa
 *   ESC 0                 interlineado 1/8" = 24 puntos (las franjas quedan pegadas)
 *   ESC k n1 n2 d…  LF    franja de 24 puntos de alto; n1 + n2·256 = bytes por fila,
 *                         datos fila por fila, bit 7 = píxel de la izquierda, 1 = negro
 *   ESC z 1               interlineado normal
 *   LF LF LF              margen antes del corte (tal cual la prueba en papel)
 *   ESC d 3               corte parcial
 * El ticket salió completo, sin rayas entre franjas y cortado al final.
 */
import 'server-only';

const ESC = 0x1b;
const BAND = 24;

/**
 * Codifica una imagen en gris (1 byte por píxel, < 128 = negro) a StarPRNT.
 * Pura: sin sharp, para testearla sin imagen.
 */
export function encodeStarPrnt(gray: Uint8Array, width: number, height: number): Buffer {
  const bytesPerRow = Math.ceil(width / 8);
  const bands = Math.ceil(height / BAND);
  const out = Buffer.alloc(2 + 2 + bands * (4 + bytesPerRow * BAND + 1) + 3 + 3 + 3);
  let o = 0;
  out[o++] = ESC; out[o++] = 0x40; // ESC @
  out[o++] = ESC; out[o++] = 0x30; // ESC 0
  for (let b = 0; b < bands; b++) {
    out[o++] = ESC; out[o++] = 0x6b; out[o++] = bytesPerRow & 0xff; out[o++] = bytesPerRow >> 8;
    for (let y = 0; y < BAND; y++) {
      const py = b * BAND + y;
      if (py < height) {
        const row = py * width;
        for (let x = 0; x < width; x++) {
          if (gray[row + x] < 128) out[o + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
      o += bytesPerRow; // fila de relleno (blanca) si la imagen no llena la última franja
    }
    out[o++] = 0x0a; // LF
  }
  out[o++] = ESC; out[o++] = 0x7a; out[o++] = 0x01; // ESC z 1
  out[o++] = 0x0a; out[o++] = 0x0a; out[o++] = 0x0a; // LF LF LF
  out[o++] = ESC; out[o++] = 0x64; out[o++] = 0x03; // ESC d 3
  return out;
}

/** PNG del ticket (render-png.ts) → job StarPRNT listo para la impresora. */
export async function pngToStarPrnt(png: Buffer): Promise<Buffer> {
  const { default: sharp } = await import('sharp');
  const { data, info } = await sharp(png)
    .flatten({ background: '#ffffff' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 1) throw new Error(`starprnt: expected 1 channel, got ${info.channels}`);
  return encodeStarPrnt(data, info.width, info.height);
}
