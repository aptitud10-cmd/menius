'use client';

import { useEffect, type RefObject } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Último salto de foco del documento: quién lo perdió y quién lo ganó. Sirve
 * para saber quién abrió una hoja cuyo campo tiene `autoFocus`: React enfoca el
 * campo antes de que corra el efecto, y en ese momento `activeElement` ya es el
 * campo de adentro, no el botón que la abrió.
 */
let lastBlur: { from: Element; to: EventTarget | null } | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'focusout',
    (e) => {
      if (e.target instanceof Element) lastBlur = { from: e.target, to: e.relatedTarget };
    },
    true,
  );
}

/**
 * Hoja/modal de verdad para el teclado y el lector de pantalla, sin cambiar
 * nada de lo que se ve (auditoría de accesibilidad 2026-12-15):
 *
 * - Al abrir, si el foco no quedó ya adentro, pasa al panel (que debe tener
 *   tabIndex={-1} y sin contorno al enfocarse). El lector anuncia la hoja.
 * - Tab y Shift+Tab dan la vuelta dentro del panel en vez de irse al menú de
 *   atrás. Si otra hoja modal está encima (la ficha sobre el buscador), no se
 *   mete: esa hoja maneja su propio foco.
 * - Al cerrar, el foco vuelve al botón que la abrió, pero solo si ese botón
 *   tenía el foco. Con el dedo en el iPhone los botones no toman foco, así que
 *   ahí no se mueve nada (ni aparece ningún anillo).
 */
export function useModalFocus(open: boolean, panelRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const panel0 = panelRef.current;
    const active = document.activeElement;
    let opener: HTMLElement | null = null;
    if (active instanceof HTMLElement && active !== document.body) {
      if (!panel0?.contains(active)) opener = active;
      else if (lastBlur && lastBlur.to === active && lastBlur.from instanceof HTMLElement && !panel0.contains(lastBlur.from)) {
        opener = lastBlur.from;
      }
    }

    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (panel && panel.getClientRects().length > 0 && !panel.contains(document.activeElement)) {
        panel.focus({ preventScroll: true });
      }
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented) return;
      const panel = panelRef.current;
      // Sin panel dibujado (p. ej. la hoja del teléfono abierta en una pantalla
      // ancha, oculta con CSS) no se atrapa nada: el teclado quedaría trabado.
      if (!panel || panel.getClientRects().length === 0) return;
      const current = document.activeElement;
      const inside = !!current && panel.contains(current);
      if (!inside && current instanceof Element) {
        // El foco está en otra hoja modal abierta encima: que se arregle ella.
        const other = current.closest('[aria-modal="true"]');
        if (other && !other.contains(panel)) return;
      }
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"]'),
      );
      if (nodes.length === 0) {
        e.preventDefault();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && (!inside || current === first || current === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || current === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      // Solo si el foco se perdió (quedó en la hoja que se va o en ningún lado):
      // si ya lo tomó otra cosa (otra hoja que se abrió), se respeta.
      const now = document.activeElement;
      const lost = !now || now === document.body || (!!panel0 && panel0.contains(now));
      if (opener && opener.isConnected && lost) opener.focus({ preventScroll: true });
    };
  }, [open, panelRef]);
}
