import { useTransform, type MotionValue } from "framer-motion";
import type { RefObject } from "react";

/**
 * Opacidad del fondo oscuro detrás de una hoja del teléfono (ficha, carrito),
 * atada a su posición: 1 con la hoja arriba, 0 con la hoja afuera. Antes el
 * fondo tenía su propio fundido de 0,12-0,18 s: al cerrar arrastrando quedaba
 * oscuro con la hoja ya afuera y después "se prendía la luz" de golpe, y al
 * cerrar con la X se aclaraba con la hoja todavía tapando la pantalla
 * (Pedro 2026-12-14: destellos). Así baja junto con la hoja, como en iOS.
 *
 * `y` puede venir en px (arrastre, cierre) o en "%" (entrada desde "100%").
 */
export function useSheetBackdropOpacity(
  y: MotionValue<number | string>,
  sheetRef: RefObject<HTMLElement | null>,
): MotionValue<number> {
  return useTransform(y, (v) => {
    const h =
      sheetRef.current?.offsetHeight ||
      (typeof window === "undefined" ? 1 : window.innerHeight);
    const px = typeof v === "string" ? (parseFloat(v) / 100) * h : v;
    if (!Number.isFinite(px)) return 1;
    return Math.min(1, Math.max(0, 1 - px / h));
  });
}

/** Posición actual de la hoja en px (la entrada la deja en "%"). */
export function sheetOffsetPx(v: number | string, sheetHeight: number): number {
  const px = typeof v === "string" ? (parseFloat(v) / 100) * sheetHeight : v;
  return Number.isFinite(px) ? px : 0;
}
