'use client';

import { useEffect, useState, type ReactNode } from 'react';
import s from './TrackerLive.module.css';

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

// ───────────── "● En vivo · hace 5 s" ─────────────
export function LiveBadge({ lastAt, offline, en }: { lastAt: number | null; offline: boolean; en: boolean }) {
  const now = useNow(1000, !offline);
  if (offline) return <span className={`${s.live} ${s.liveOff}`}><i aria-hidden />{en ? 'Offline' : 'Sin conexión'}</span>;
  const age = lastAt == null || now == null ? 0 : Math.max(0, Math.floor((now - lastAt) / 1000));
  const txt = age < 60 ? (en ? `${age}s ago` : `hace ${age} s`) : (en ? `${Math.floor(age / 60)} min ago` : `hace ${Math.floor(age / 60)} min`);
  return (
    <span className={s.live}>
      <i aria-hidden />
      {en ? 'Live' : 'En vivo'}<span className={s.liveAge}> · {txt}</span>
    </span>
  );
}

// ───────────── Barra verde por tramos ─────────────
export type LiveSeg = {
  /** Cuándo empezó el tramo (ms). */
  from: number;
  /** Cuándo se espera que termine (ms); null = depende del cliente (no se llena con el tiempo). */
  to: number | null;
  /** Tramo que espera algo (listo en el mostrador, en la puerta): brillo verde, sin llenarse. */
  wait?: boolean;
  /** Relleno fijo del tramo en espera (0–1). */
  fixed?: number;
};
export type LiveLabel = { text: string; time: string };

export function LiveBar({ segs, cur, labels, en }: { segs: LiveSeg[]; cur: number; labels: LiveLabel[]; en: boolean }) {
  const active = cur < segs.length ? segs[cur] : null;
  const ticking = !!active && !active.wait && active.to != null;
  const now = useNow(1000, ticking);
  let p = 0;
  if (active && now != null) {
    if (active.wait) p = active.fixed ?? 0;
    else if (active.to != null) {
      const span = active.to - active.from;
      p = span > 0 ? easeFill(clamp01((now - active.from) / span)) : 0.95;
    }
  }
  const pct = Math.round(cur >= segs.length ? 100 : ((cur + p) / segs.length) * 100);
  return (
    <div className={s.barWrap}>
      <div className={s.bar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
        aria-valuetext={labels[Math.min(cur, labels.length - 1)]?.text} aria-label={en ? 'Order progress' : 'Avance del pedido'}>
        {segs.map((sg, i) => {
          const done = i < cur;
          const on = i === cur;
          const w = now == null ? 0 : done ? 1 : on ? p : 0;
          return (
            <div key={i} className={`${s.seg} ${done ? s.segDone : ''} ${on && ticking ? s.segOn : ''} ${on && sg.wait ? s.segWait : ''}`}>
              <div className={s.fill} style={{ width: `${(w * 100).toFixed(2)}%` }} />
            </div>
          );
        })}
      </div>
      <div className={s.labels} aria-hidden>
        {labels.map((l, i) => (
          <span key={i} className={i === Math.min(cur, labels.length - 1) ? s.labelNow : undefined}>
            <b>{l.text}</b>
            <time>{l.time || ' '}</time>
          </span>
        ))}
      </div>
    </div>
  );
}

// ───────────── Anillo de la hora (arco del total + punto que da la vuelta cada minuto) ─────────────
/**
 * El arco dice cuánto va del total (avanza, no gira). Un punto con estela da la vuelta
 * en 60 s empezando arriba y cierra la vuelta justo cuando baja el minuto, que rueda.
 * Nunca muestra segundos ni números negativos: pasada la hora, arco lleno y "ya casi".
 */
export function EtaRing({ start, target, en, lateTone }: { start: number; target: number; en: boolean; lateTone: 'green' | 'amber' }) {
  const [now, setNow] = useState<number | null>(null);
  const [visKey, setVisKey] = useState(0);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      const rem = target - n;
      if (rem <= 0) return;
      // Despierta justo al cambiar el minuto (y cada 15 s para que el arco avance).
      t = setTimeout(tick, Math.min((rem % 60_000 || 60_000) + 40, 15_000));
    };
    t = setTimeout(tick, 0);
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
      {now != null && !late && <Orbit key={`${target}:${visKey}`} target={target} />}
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

/** El punto con estela. La fase se calcula UNA vez al montar (cambiar el delay después adelantaría la animación). */
function Orbit({ target }: { target: number }) {
  const [delay] = useState(() => {
    const rem = target - Date.now();
    const intoLap = 60_000 - (((rem % 60_000) + 60_000) % 60_000 || 60_000);
    return -intoLap / 1000;
  });
  return <i className={s.orbit} style={{ animationDelay: `${delay.toFixed(3)}s` }} />;
}

// ───────────── Recuadro negro de la hora ─────────────
export function LiveEta({ lbl, val, suf, ctx, muted, words, ring, flash }: {
  lbl: string; val: string; suf?: string; ctx?: ReactNode; muted?: boolean; words?: boolean;
  ring?: ReactNode;
  /** Cambio de hora desde el Counter: destello verde (más rápido) o ámbar (más tiempo). */
  flash?: { key: number; faster: boolean } | null;
}) {
  return (
    <div key={flash?.key ?? 0} className={`${s.eta} ${flash ? (flash.faster ? s.flashFast : s.flashSlow) : ''}`}>
      <div className={s.etaMain}>
        <span className={s.etaLbl}>{lbl}</span>
        <b key={val} className={`${s.etaVal} ${words ? s.etaWords : ''} ${muted ? s.etaMuted : ''} ${s.roll}`}>
          {val}{suf && <small>{suf}</small>}
        </b>
        {ctx && <span className={s.etaCtx}>{ctx}</span>}
      </div>
      {ring}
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
