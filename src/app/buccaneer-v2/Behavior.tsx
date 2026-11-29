'use client';

import { useEffect } from 'react';

/**
 * All the page's client behavior in one place, driven by data attributes on
 * `.b2-root` so the markup stays server-rendered and the CSS does the rest.
 *
 * - data-filled   : header paints its ground (desktop; mobile/tablet are always opaque)
 * - data-bar      : mobile sticky bar visible (hero CTA is above the viewport and
 *                   the Close CTA is not on screen — AD 24.7)
 * - data-wm-off   : the hero lockup B is not on screen, so the header shows lockup A
 *                   (desktop; one gothic logo at a time, hard cut — AD 25.5)
 *
 * Observers use the viewport as root, so it does not matter whether the scroller
 * is the document (desktop) or `.b2-scroll` (touch / <=767px). No scroll listeners.
 */

export default function Behavior() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.b2-root');
    if (!root) return;

    const observers: IntersectionObserver[] = [];
    let heroGone = false;
    let closeVisible = false;
    const syncBar = () => root.toggleAttribute('data-bar', heroGone && !closeVisible);

    const watch = (id: string, cb: (e: IntersectionObserverEntry) => void, rootMargin?: string) => {
      const el = document.getElementById(id);
      if (!el) return;
      const io = new IntersectionObserver(([e]) => cb(e), { rootMargin });
      io.observe(el);
      observers.push(io);
    };
    watch('b2-top-sentinel', (e) => root.toggleAttribute('data-filled', !e.isIntersecting));
    // Hidden lockup (mobile, tablet, short desktop) never intersects → header keeps lockup A.
    watch('b2-wm-hero', (e) => root.toggleAttribute('data-wm-off', !e.isIntersecting), '-72px 0px 0px 0px');
    watch('b2-hero-cta', (e) => {
      heroGone = !e.isIntersecting && e.boundingClientRect.top < 0;
      syncBar();
    });
    watch('b2-close-cta', (e) => {
      closeVisible = e.isIntersecting;
      syncBar();
    });

    return () => {
      observers.forEach((io) => io.disconnect());
    };
  }, []);

  return null;
}
