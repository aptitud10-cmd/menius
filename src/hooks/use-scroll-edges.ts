'use client';

import { useEffect, useState, type RefObject } from 'react';

/**
 * Whether a horizontal scroller can still move left / right. The carousels used
 * to show their arrows whenever they had more than 2 cards, so 3 cards that fit
 * got arrows that did nothing — "the scroll doesn't work" (Pedro, 2026-12-01).
 * `deps` re-measures when the cards change.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- caller-provided deps
  }, [ref, ...deps]);

  return edges;
}
