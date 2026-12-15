'use client';

import { useEffect, useId, useRef } from 'react';

/**
 * The dining room clock, running: hands drawn over the photo of its face (S10 / S10w,
 * where the photographed hands were removed) and set to the time on Astoria Boulevard,
 * wherever the visitor is.
 *
 * Geometry is in the photo's own pixels. The hand images were traced from the real hands
 * in the same photo (20261214_084706812), so they are a 2x matte in source pixels:
 * hour 34x108, minute 16x159 (pivot at the bottom center), the second hand and the hub cap
 * are drawn to the measured size. `pivot` and `scale` place them on each crop.
 */
type Variant = {
  /** viewBox of the crop: the photo's size */
  w: number;
  h: number;
  /** the hub, in crop pixels */
  pivot: [number, number];
  /** crop pixels per source pixel */
  scale: number;
  /** colors measured on the photo (the phone crop has its wall light evened out, hence lighter) */
  ink: string;
  hub: string;
};

const VARIANTS = {
  // reloj-pared-vivo.webp: 1000x1396 crop, light evened out per row
  wall: { w: 1000, h: 1396, pivot: [502.57, 631.05], scale: 0.8019, ink: '#382419', hub: '#968477' },
  // salon-reloj-vivo.webp: 2400x1324, the photo as shot
  room: { w: 2400, h: 1324, pivot: [1194.81, 612.92], scale: 0.5577, ink: '#331e14', hub: '#8a6f60' },
} satisfies Record<string, Variant>;

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

function nowOnAstoria(): { h: number; m: number; s: number } {
  const parts = NY.formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { h: get('hour') % 24, m: get('minute'), s: get('second') };
}

export default function LiveClock({ variant }: { variant: keyof typeof VARIANTS }) {
  const v: Variant = VARIANTS[variant];
  const id = useId().replace(/:/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const hRef = useRef<SVGGElement>(null);
  const mRef = useRef<SVGGElement>(null);
  const sRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let timer: number | undefined;
    let lastS = -1;
    let turns = 0; // the second hand always moves forward: 59 -> 60, never back to 0

    const set = (animate: boolean) => {
      const { h, m, s } = nowOnAstoria();
      if (s < lastS) turns += 1;
      lastS = s;
      const hourDeg = ((h % 12) + m / 60 + s / 3600) * 30;
      const minDeg = (m + s / 60) * 6;
      const secDeg = (turns * 60 + s) * 6;
      hRef.current?.setAttribute('transform', `rotate(${hourDeg.toFixed(3)})`);
      mRef.current?.setAttribute('transform', `rotate(${minDeg.toFixed(3)})`);
      const sec = sRef.current;
      if (sec) {
        sec.style.transition = animate ? '' : 'none';
        sec.style.transform = `rotate(${secDeg}deg)`;
      }
    };

    const tick = () => {
      set(true);
      // land on the next whole second, like the movement does
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    const start = () => {
      if (timer !== undefined) return;
      set(false);
      svg.dataset.on = '';
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    const stop = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };

    // Only run while it is on screen; set the time once right away so it is never wrong.
    set(false);
    svg.dataset.on = '';
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()), { rootMargin: '200px 0px' });
    io.observe(svg);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        lastS = -1;
        set(false);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const [px, py] = v.pivot;
  const k = v.scale;
  return (
    <svg
      ref={svgRef}
      className="b2-clock"
      viewBox={`0 0 ${v.w} ${v.h}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* the hands sit a few millimetres off the face: a soft shadow below them, lamps above */}
        <filter id={`${id}-s`} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceAlpha" stdDeviation="1.1" result="a" />
          <feOffset in="a" dx="0.4" dy="1.6" result="o" />
          <feComponentTransfer in="o" result="sh">
            <feFuncA type="linear" slope="0.3" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode in="sh" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        {/* the traced hands are black mattes: give them the hands' color */}
        <filter id={`${id}-c`} colorInterpolationFilters="sRGB">
          <feFlood floodColor={v.ink} />
          <feComposite in2="SourceAlpha" operator="in" />
        </filter>
        <radialGradient id={`${id}-g`} cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#2a1a12" stopOpacity="0.35" />
        </radialGradient>
      </defs>
      <g transform={`translate(${px} ${py}) scale(${k})`} filter={`url(#${id}-s)`}>
        <g ref={hRef} transform="rotate(0)">
          <image href="/buccaneer/v2/aguja-hora.webp" x={-17} y={-106} width={34} height={108} filter={`url(#${id}-c)`} />
        </g>
        <g ref={mRef} transform="rotate(0)">
          <image href="/buccaneer/v2/aguja-minuto.webp" x={-8} y={-157} width={16} height={159} filter={`url(#${id}-c)`} />
        </g>
        <g ref={sRef} className="b2-clock__s">
          <path d="M-1.05 0 L-0.6 -128 L0 -131 L0.6 -128 L1.05 0 L1.3 24 L-1.3 24 Z" fill={v.ink} />
        </g>
        <circle r={8.6} fill={v.ink} />
        <circle r={4.7} fill={v.hub} />
        <circle r={4.7} fill={`url(#${id}-g)`} />
        <circle r={1.3} fill={v.ink} opacity={0.7} />
      </g>
    </svg>
  );
}
