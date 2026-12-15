'use client';

import { useEffect, useState } from 'react';

/**
 * Temporary diagnostic panel, only with `?diag=1` in the address (2026-12-15).
 * Chrome on iPhone stops the page before "Powered by MENIUS" while Safari reaches it;
 * headless browsers cannot reproduce Chrome's toolbars, so this measures the real phone.
 * Remove once the cause is known.
 */

const PROBES = ['100dvh', '100svh', '100lvh', 'env(safe-area-inset-top)', 'env(safe-area-inset-bottom)'] as const;

function px(n: number | undefined): string {
  return n === undefined ? '-' : String(Math.round(n));
}

function measure(probes: HTMLElement[]): string[] {
  const root = document.querySelector<HTMLElement>('.b2-root.b2-scroll');
  const dock = document.querySelector<HTMLElement>('.b2-dock');
  const foot = document.querySelector<HTMLElement>('.b2-foot');
  const fine = document.querySelector<HTMLElement>('.b2-foot__fine');
  const hdr = document.querySelector<HTMLElement>('.b2-hdr');
  const vv = window.visualViewport;
  const r = root?.getBoundingClientRect();
  const d = dock?.getBoundingClientRect();
  const f = foot?.getBoundingClientRect();
  const p = fine?.getBoundingClientRect();
  const h = hdr?.getBoundingClientRect();
  const ua = navigator.userAgent;
  const browser = /CriOS/.test(ua) ? 'Chrome iOS' : /FxiOS/.test(ua) ? 'Firefox iOS' : /Safari/.test(ua) ? 'Safari' : 'otro';
  const probeVals = probes.map((el, i) => `${PROBES[i].replace('env(safe-area-inset-', 'safe-').replace(')', '')}=${px(el.getBoundingClientRect().height)}`);
  const rest = root ? root.scrollHeight - root.clientHeight - root.scrollTop : undefined;
  return [
    `${browser}  screen ${screen.width}x${screen.height}  dpr ${window.devicePixelRatio}`,
    `inner ${window.innerWidth}x${window.innerHeight}  docClient ${document.documentElement.clientHeight}`,
    `vv h ${px(vv?.height)} top ${px(vv?.offsetTop)} scale ${vv ? vv.scale.toFixed(2) : '-'}`,
    probeVals.join('  '),
    `scroller top ${px(r?.top)} bottom ${px(r?.bottom)} client ${px(root?.clientHeight)}`,
    `scrollTop ${px(root?.scrollTop)} / max ${px(root ? root.scrollHeight - root.clientHeight : undefined)}  falta ${px(rest)}`,
    `hdr bottom ${px(h?.bottom)}  dock top ${px(d?.top)} bottom ${px(d?.bottom)} h ${px(d?.height)}`,
    `pie top ${px(f?.top)} bottom ${px(f?.bottom)} h ${px(f?.height)}`,
    `Powered bottom ${px(p?.bottom)}  vs dock top: ${p && d ? px(p.bottom - d.top) : '-'}`,
  ];
}

export default function DiagHud() {
  const [lines, setLines] = useState<string[] | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('diag') !== '1') return;
    const probes = PROBES.map((v) => {
      const el = document.createElement('div');
      el.style.cssText = `position:fixed;left:0;top:0;width:1px;visibility:hidden;pointer-events:none;height:${v.startsWith('env') ? '0' : v};${v.startsWith('env') ? `padding-top:${v};` : ''}`;
      document.body.appendChild(el);
      return el;
    });
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setLines(measure(probes)));
    };
    const root = document.querySelector<HTMLElement>('.b2-root.b2-scroll');
    update();
    root?.addEventListener('scroll', update, { passive: true });
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    const timer = window.setInterval(update, 1000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
      root?.removeEventListener('scroll', update);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      probes.forEach((el) => el.remove());
    };
  }, []);

  if (!lines) return null;
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: '30%',
        left: 6,
        right: 6,
        zIndex: 2147483647,
        padding: '6px 8px',
        background: 'rgba(0,0,0,0.82)',
        color: '#7CFC00',
        font: '11px/1.45 ui-monospace, Menlo, monospace',
        whiteSpace: 'pre-wrap',
        pointerEvents: 'none',
        borderRadius: 6,
      }}
    >
      {lines.join('\n')}
    </div>
  );
}
