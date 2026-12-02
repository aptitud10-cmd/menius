// @vitest-environment node
/**
 * PNG → StarPRNT (lib/printing/starprnt.ts). El formato se validó en papel en la
 * mC-Print3 (2026-12-02); estos tests fijan esos bytes para que no cambien sin querer.
 */
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { encodeStarPrnt, pngToStarPrnt } from '@/lib/printing/starprnt';

const HEAD = [0x1b, 0x40, 0x1b, 0x30];
const TAIL = [0x1b, 0x7a, 0x01, 0x0a, 0x0a, 0x0a, 0x1b, 0x64, 0x03];

describe('encodeStarPrnt', () => {
  it('franjas de 24 puntos con ESC k, bit 7 = izquierda, relleno blanco y corte al final', () => {
    // 10×30: dos franjas (24 + 6 filas de 30 → la 2ª se rellena), 2 bytes por fila.
    const w = 10, h = 30;
    const gray = new Uint8Array(w * h).fill(255);
    gray[0] = 0;              // fila 0, x 0 → bit 7 del 1er byte
    gray[9] = 0;              // fila 0, x 9 → bit 6 del 2º byte
    gray[25 * w + 3] = 0;     // fila 25 (2ª franja, fila 1), x 3 → bit 4

    const out = encodeStarPrnt(gray, w, h);
    const bandLen = 4 + 2 * 24 + 1;
    expect(out.length).toBe(HEAD.length + 2 * bandLen + TAIL.length);
    expect([...out.subarray(0, 4)]).toEqual(HEAD);
    expect([...out.subarray(out.length - TAIL.length)]).toEqual(TAIL);

    const b1 = out.subarray(4, 4 + bandLen);
    expect([...b1.subarray(0, 4)]).toEqual([0x1b, 0x6b, 2, 0]);
    expect(b1[4]).toBe(0x80);
    expect(b1[5]).toBe(0x40);
    expect(b1[bandLen - 1]).toBe(0x0a);

    const b2 = out.subarray(4 + bandLen, 4 + 2 * bandLen);
    expect([...b2.subarray(0, 4)]).toEqual([0x1b, 0x6b, 2, 0]);
    expect(b2[4 + 2 * 1]).toBe(0x10);
    // Filas 6..23 de la 2ª franja: fuera de la imagen → blancas.
    expect(b2.subarray(4 + 2 * 6, 4 + 2 * 24).every((v) => v === 0)).toBe(true);
  });
});

describe('pngToStarPrnt', () => {
  it('un PNG 1-bit de 576 px da 72 bytes por fila', async () => {
    const w = 576, h = 50;
    const raw = Buffer.alloc(w * h, 255);
    raw.fill(0, 0, w); // primera fila negra
    const png = await sharp(raw, { raw: { width: w, height: h, channels: 1 } })
      .png({ palette: true, colours: 2 }).toBuffer();

    const out = await pngToStarPrnt(png);
    const bands = Math.ceil(h / 24);
    expect(out.length).toBe(HEAD.length + bands * (4 + 72 * 24 + 1) + TAIL.length);
    expect([...out.subarray(4, 8)]).toEqual([0x1b, 0x6b, 72, 0]);
    expect(out.subarray(8, 8 + 72).every((v) => v === 0xff)).toBe(true);
    expect(out[8 + 72]).toBe(0);
  });
});

describe('warmRenderer', () => {
  it('dibuja el ticket diminuto sin fallar y queda cacheado', async () => {
    const { warmRenderer } = await import('@/lib/printing/render-png');
    const a = warmRenderer();
    expect(warmRenderer()).toBe(a);
    await expect(a).resolves.toBeUndefined();
  });
});
