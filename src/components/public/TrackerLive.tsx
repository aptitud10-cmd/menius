'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import s from './TrackerLive.module.css';
import type { Moment } from './TrackerMoments';

/**
 * Seguimiento en vivo en una pantalla (maqueta 66AguFrGCFm5z4R2vcD49P, Pedro 2026-12-16).
 * Piezas chicas con su propio reloj: el OrderTracker (2000+ líneas) NO se vuelve a
 * dibujar cada segundo; solo se redibuja la pieza que cambia.
 * Solo CSS (transform / opacity / width): nada de framer-motion, que hizo parpadear
 * la hamburguesa en iPhone.
 */

export { s as liveCss };

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Lineal hasta 85 %, después se acerca despacio sin llegar sola: solo un cambio real la completa. */
export const easeFill = (p: number) => (p <= 0.85 ? p : 0.85 + 0.1 * (1 - Math.exp(-(p - 0.85) / 0.35)));

/**
 * Reloj que avanza cada `ms` mientras `on`. Es null hasta montar: el HTML del servidor
 * y el primer dibujo del celular salen iguales (sin hora no hay diferencia), y al abrir
 * la barra y el arco se llenan solos hasta donde van.
 */
function useNow(ms: number, on = true): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const id = on ? setInterval(() => setNow(Date.now()), ms) : undefined;
    return () => { clearTimeout(first); if (id) clearInterval(id); };
  }, [ms, on]);
  return now;
}

// ───────────── "● En vivo" ─────────────
/** Quieto: un contador de segundos cambiando en la esquina es ruido. Solo si pasa más de
 *  1 min sin datos dice "hace N min" (ahí sí le sirve al cliente saberlo). */
export function LiveBadge({ lastAt, offline, en }: { lastAt: number | null; offline: boolean; en: boolean }) {
  const now = useNow(15_000, !offline);
  if (offline) return <span className={`${s.live} ${s.liveOff}`}><i aria-hidden />{en ? 'Offline' : 'Sin conexión'}</span>;
  const mins = lastAt == null || now == null ? 0 : Math.floor((now - lastAt) / 60_000);
  return (
    <span className={s.live}>
      <i aria-hidden />
      {en ? 'Live' : 'En vivo'}{mins >= 1 && <span> · {en ? `${mins} min ago` : `hace ${mins} min`}</span>}
    </span>
  );
}

// ───────────── Barra verde por tramos ─────────────
export type LiveSeg = {
  /** Cuándo empezó el tramo (ms). */
  from: number;
  /** Cuándo se espera que termine (ms); null = depende del cliente (no se llena con el tiempo). */
  to: number | null;
  /** Tramo que espera algo (listo en el mostrador, en la puerta): no se llena con el tiempo. */
  wait?: boolean;
  /** Relleno fijo del tramo en espera (0–1). */
  fixed?: number;
};
export type LiveLabel = { text: string; time: string };

export function LiveBar({ segs, cur, labels, en, pulse, replay }: {
  segs: LiveSeg[]; cur: number; labels: LiveLabel[]; en: boolean;
  /** Momento en curso: la etiqueta del paso actual aparece con un fundido. */
  pulse?: number | null;
  /** Momento repetido al volver a la página: el tramo que se completó se llena de un tirón. */
  replay?: number | null;
}) {
  const active = cur < segs.length ? segs[cur] : null;
  const ticking = !!active && !active.wait && active.to != null;
  // Cada 5 s (la transición de 5 s lineal la hace continua): antes redibujaba cada segundo.
  const now = useNow(5000, ticking);
  let p = 0;
  if (active && now != null) {
    if (active.wait) p = active.fixed ?? 0;
    else if (active.to != null) {
      const span = active.to - active.from;
      p = span > 0 ? easeFill(clamp01((now - active.from) / span)) : 0.95;
    }
  }
  // Nunca hacia atrás: si el local da más tiempo, la barra espera quieta a que el reloj la
  // alcance (retroceder se lee como "se perdió el pedido"). Se reinicia al cambiar de tramo.
  const peak = useRef<{ cur: number; p: number }>({ cur, p: 0 });
  if (peak.current.cur !== cur) peak.current = { cur, p: 0 };
  if (now != null && !active?.wait) { if (p < peak.current.p) p = peak.current.p; else peak.current.p = p; }
  const pct = Math.round(cur >= segs.length ? 100 : ((cur + p) / segs.length) * 100);
  // La etiqueta se anima solo si el paso cambió CON el momento (no si después avanza por tiempo).
  const [pulseAt, setPulseAt] = useState({ pulse, cur });
  if (pulseAt.pulse !== pulse) setPulseAt({ pulse, cur });
  const labelAnim = !!pulse && pulseAt.pulse === pulse && pulseAt.cur === cur;
  const barRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!replay || !barRef.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // El que se acaba de completar (o el de la puerta, que se llena entero esperando).
    const i = cur < segs.length && segs[cur]?.wait && segs[cur]?.fixed === 1 ? cur : Math.min(cur, segs.length) - 1;
    const f = barRef.current.querySelectorAll<HTMLElement>(`.${s.fill}`)[i];
    if (!f?.animate) return;
    f.animate([{ transform: 'translateX(-100%)' }, { transform: f.style.transform || 'none' }], { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)' });
  // Solo al repetir un momento.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay]);
  return (
    <div className={s.barWrap}>
      <div ref={barRef} className={s.bar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
        aria-valuetext={labels[Math.min(cur, labels.length - 1)]?.text} aria-label={en ? 'Order progress' : 'Avance del pedido'}>
        {segs.map((sg, i) => {
          const done = i < cur;
          const on = i === cur;
          const w = now == null ? 0 : done ? 1 : on ? p : 0;
          return (
            <div key={i} className={`${s.seg} ${done ? s.segDone : ''}`}>
              {/* Tramo en espera (puerta): su relleno es fijo, se llena de un tirón y no en 5 s. */}
              <div className={`${s.fill} ${on && sg.wait ? s.fillWait : ''}`} style={{ transform: `translateX(${((w - 1) * 100).toFixed(2)}%)` }} />
            </div>
          );
        })}
      </div>
      <div className={s.labels} aria-hidden>
        {labels.map((l, i) => (
          <span key={i} className={i === Math.min(cur, labels.length - 1) ? s.labelNow : undefined}>
            {i === Math.min(cur, labels.length - 1) && labelAnim ? <b key={pulse} className={s.mLabel}>{l.text}</b> : <b>{l.text}</b>}
            <time>{l.time || ' '}</time>
          </span>
        ))}
      </div>
    </div>
  );
}

// ───────────── Anillo de la hora (arco del total + punto que da la vuelta cada minuto) ─────────────
/**
 * El arco dice cuánto va del total (avanza, no gira). Un punto con estela corta da la vuelta
 * en 60 s empezando arriba y cierra la vuelta justo cuando baja el minuto, que rueda.
 * Nunca muestra segundos ni números negativos: pasada la hora, arco lleno y "ya casi".
 */
export function EtaRing({ start, target, en, lateTone }: { start: number; target: number; en: boolean; lateTone: 'green' | 'amber' }) {
  const [now, setNow] = useState<number | null>(null);
  const [visKey, setVisKey] = useState(0);
  // La hora del punto solo se mueve si la llegada cambia de verdad (>15 s): con GPS llega cada 3 s
  // y reiniciar el punto en cada aviso lo hacía saltar.
  const [orbitT, setOrbitT] = useState(target);
  if (Math.abs(target - orbitT) > 15_000) setOrbitT(target);
  // Layout effect: al cambiar la hora, el reloj se pone al día ANTES de pintar (si no, un cuadro
  // salía con el reloj viejo y el número subía un minuto y volvía: 9→10→9).
  useLayoutEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      const rem = target - n;
      if (rem <= 0) return;
      // Despierta justo al cambiar el minuto (y cada 15 s para que el arco avance).
      t = setTimeout(tick, Math.min((rem % 60_000 || 60_000) + 40, 15_000));
    };
    tick(); // también al aparecer el anillo (p. ej. al pasar a "En camino"): sin un cuadro vacío
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      if (t) clearTimeout(t);
      setVisKey((k) => k + 1); // el punto vuelve a sincronizarse con el reloj
      t = setTimeout(tick, 0);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { if (t) clearTimeout(t); document.removeEventListener('visibilitychange', onVis); };
  }, [target]);

  // Antes de montar (now null): arco vacío, sin punto ni número; un instante después entran.
  const rem = now == null ? 1 : target - now;
  const late = now != null && rem <= 0;
  const frac = now == null ? 0 : late ? 1 : clamp01((now - start) / Math.max(1, target - start));
  const mins = Math.max(1, Math.ceil(rem / 60_000));
  const C = 2 * Math.PI * 30;
  return (
    <div className={`${s.ring} ${late ? (lateTone === 'amber' ? s.ringAmber : s.ringDone) : ''}`} aria-hidden>
      <svg viewBox="0 0 68 68">
        <circle className={s.track} cx="34" cy="34" r="30" />
        <circle className={s.arc} cx="34" cy="34" r="30" strokeDasharray={C} strokeDashoffset={(C * (1 - frac)).toFixed(2)} />
      </svg>
      {now != null && !late && <Orbit key={`${orbitT}:${visKey}`} target={orbitT} />}
      <span className={s.num}>
        {late ? (
          <><b className={s.numWord}>{en ? 'soon' : 'ya'}</b><small>{en ? '' : 'casi'}</small></>
        ) : now == null ? null : (
          <><b key={mins} className={s.roll}>{mins}</b><small>min</small></>
        )}
      </span>
    </div>
  );
}

/** El punto con una estela corta. La fase se calcula UNA vez al montar (cambiar el delay después adelantaría la animación). */
function Orbit({ target }: { target: number }) {
  const [delay] = useState(() => {
    const rem = target - Date.now();
    const intoLap = 60_000 - (((rem % 60_000) + 60_000) % 60_000 || 60_000);
    return -intoLap / 1000;
  });
  return <i className={s.orbit} style={{ animationDelay: `${delay.toFixed(3)}s` }} />;
}

// ───────────── Recuadro de la hora (color según el estado) ─────────────
export type EtaTone = 'wait' | 'cooking' | 'way' | 'due' | 'ready' | 'done' | 'cancelled';

/** Sello que se dibuja y se queda: check (listo para recoger) o casa (en la puerta). */
export type EtaBadge = 'check' | 'door';
const WIPE: ReadonlySet<Moment['name']> = new Set(['due', 'ready', 'on_the_way', 'at_door']);
const POP: ReadonlySet<Moment['name']> = new Set(['due', 'ready', 'on_the_way', 'at_door']);

export function LiveEta({ lbl, val, suf, ctx, muted, words, ring, flash, tone, moment, badge, chip }: {
  lbl: string; val: string; suf?: string; ctx?: ReactNode; muted?: boolean; words?: boolean;
  ring?: ReactNode;
  /** Color del recuadro según el estado del pedido. */
  tone?: EtaTone;
  /** Cambio de hora desde el Counter: destello verde (más rápido) o ámbar (más tiempo). */
  flash?: { key: number; faster: boolean } | null;
  /** Momento en curso (maqueta 3tbCfchiARkjXrC2YnUAAG): qué se resalta. */
  moment?: Moment | null;
  badge?: EtaBadge | null;
  /** Etiqueta del ajuste del Counter ("+5 min"): queda hasta que esté listo. */
  chip?: string | null;
}) {
  const m = moment?.live ? moment.name : null;
  // El color nuevo barre al anterior (de izquierda a derecha).
  const wipe = m && WIPE.has(m) && moment?.prevTone && moment.prevTone !== tone ? moment.prevTone : null;
  // El sello se dibuja en SU momento (recoger listo / en la puerta): ahí también sale el anillo de luz.
  const stamp = !!badge && (m === 'ready' || m === 'at_door');
  const cls = [s.eta, flash ? (flash.faster ? s.flashFast : s.flashSlow) : '', m === 'fresh' ? s.mIn : '', wipe ? s.mRel : '', stamp ? s.mGlow : ''].filter(Boolean).join(' ');
  return (
    // Con momentos la clave es el momento: si fuera también el destello del ajuste, al apagarse
    // (60 s) el recuadro se volvía a montar y el "+5" se animaba otra vez sin cambio real.
    <div key={moment ? `m${moment.seq}` : `f${flash?.key ?? 0}`} data-tone={tone} className={cls}>
      {wipe && <i className={s.mWipe} data-tone={wipe} aria-hidden />}
      <div className={`${s.etaMain} ${m && POP.has(m) ? s.mPop : ''}`}>
        <span className={s.etaLbl}>{lbl}{chip && <span className={s.mChip}>{chip}</span>}</span>
        <b key={val} className={`${s.etaVal} ${words ? s.etaWords : ''} ${muted ? s.etaMuted : ''} ${m === 'fresh' ? s.mDigits : m === 'plus5' || m === 'faster' ? s.mSwap : s.roll}`}>
          {val}{suf && <small>{suf}</small>}
        </b>
        {ctx && <span className={s.etaCtx}>{ctx}</span>}
      </div>
      {ring && m === 'on_the_way' ? <div className={s.ringIn}>{ring}</div> : ring}
      {badge && (
        <svg className={`${s.badge} ${badge === 'door' ? s.badgeDoor : ''} ${stamp ? s.badgeDraw : ''}`} viewBox="0 0 52 52" aria-hidden>
          <circle cx="26" cy="26" r="23" />
          <path d={badge === 'door' ? 'M15.5 25.5 26 16.5l10.5 9M19 23v12.5h14V23M23.5 35.5v-6.5h5v6.5' : 'M15 27l7.5 7.5L37.5 19'} />
        </svg>
      )}
    </div>
  );
}

// ───────────── Última novedad real ─────────────
export function LiveFeed({ at, text, tone }: { at: string; text: string; tone?: 'fast' | 'slow' }) {
  return (
    <p className={s.feed}>
      <span key={`${at}|${text}`} className={tone === 'fast' ? s.feedFast : tone === 'slow' ? s.feedSlow : undefined}>
        {at && <time>{at}</time>}{text}
      </span>
    </p>
  );
}

// ───────────── Qué hacer: dónde recoger / a dónde va (sin mapa: un pin solo no decía nada) ─────────────
export function LivePlace({ label, address, hint, href, cta, icon = 'pin' }: {
  label: string; address: string; hint?: string | null; href?: string; cta?: string; icon?: 'pin' | 'home';
}) {
  const body = (
    <>
      <span className={s.placePin} aria-hidden>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {icon === 'home'
            ? <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></>
            : <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>}
        </svg>
      </span>
      <span className={s.placeTxt}><small>{label}</small><b>{address}</b>{hint && <i>{hint}</i>}</span>
      {cta && <em>{cta}</em>}
    </>
  );
  return href
    ? <a className={s.place} href={href} target="_blank" rel="noopener noreferrer">{body}</a>
    : <div className={s.place}>{body}</div>;
}

// ───────────── Lo que pidió (mesa y pedido terminado: ahí no hay mapa) ─────────────
export type LiveItem = { key: string; name: string; qty: number; img: string | null; sub?: string | null };
const ITEM_ROW = 62; // alto de cada fila (foto de 46 + nombre y detalle)
const ITEM_HEAD = 44; // "Tu pedido" + aire de abajo de la tarjeta
/** Tablet/compu: la tarjeta toma su alto natural (no llena un cuadro); hasta este número de platos. */
const ITEM_MAX_NATURAL = 6;
/** Tarjeta quieta con los platos. Muestra los que caben en el alto que sobra y, si no
 *  caben todos, "y N más" (el detalle completo sigue en "Ver pedido"). */
export function LiveItems({ title, items, more }: { title: string; items: LiveItem[]; more: (n: number) => string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(items.length);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // Si no entra ni un plato, la tarjeta no se muestra (0): nunca tapa el pie.
    // "y N más" va en la línea del título: no cuesta una fila.
    const measure = () => {
      if (getComputedStyle(el).position === 'static') { setFit(Math.min(items.length, ITEM_MAX_NATURAL)); return; }
      const room = el.clientHeight - ITEM_HEAD;
      // El alto real de la fila (más baja en celulares bajos); sin filas todavía, el de siempre.
      const row = el.querySelector('li')?.getBoundingClientRect().height || ITEM_ROW;
      setFit(Math.max(0, Math.min(items.length, Math.floor(room / row))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length]);
  const shown = items.slice(0, fit);
  const rest = items.length - shown.length;
  return (
    <div ref={ref} className={s.items}>
      <div className={s.itemsCard} hidden={fit === 0}>
        <p className={s.itemsHead}>{title}{rest > 0 && <span>{more(rest)}</span>}</p>
        <ul>
          {shown.map((it) => (
            <li key={it.key}>
              {it.img
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={it.img} alt="" width={46} height={46} loading="lazy" />
                : <span className={s.itemsPh} aria-hidden>{it.name.charAt(0).toUpperCase()}</span>}
              <span className={s.itemsTxt}><b>{it.name}</b>{it.sub && <small>{it.sub}</small>}</span>
              <em>{it.qty}×</em>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
