'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { EtaTone } from './TrackerLive';

/**
 * Momentos del seguimiento (maqueta 3tbCfchiARkjXrC2YnUAAG, Pedro 2026-12-22: "no impresiona,
 * solo cambia de color"). Cada cambio REAL que manda el Counter o el repartidor trae su sonido,
 * su vibración y un resaltado de menos de 1,5 s que queda quieto. Nunca suena al abrir la página.
 * Lo único que suena por el paso del tiempo es "Ya debería estar listo" (recoger): el mostrador
 * casi nunca toca Listo, y esa hora es el aviso de ir (Pedro 2026-12-22); campana suave, sin sello.
 * Si el cliente no estaba mirando, la página cambia en silencio y el último momento se reproduce
 * cuando vuelve.
 */

export type MomentStage = 'pending' | 'fresh' | 'due' | 'ready' | 'on_the_way' | 'at_door' | 'done';
export type MomentName = 'fresh' | 'plus5' | 'faster' | 'due' | 'ready' | 'on_the_way' | 'at_door' | 'done';
export type Moment = {
  name: MomentName;
  /** Sube con cada momento: reinicia las animaciones. */
  seq: number;
  /** Color que tenía el recuadro antes del cambio (el nuevo lo barre). */
  prevTone: EtaTone | null;
  /** false = pasó sin que el cliente mirara: no se resalta hasta que vuelva (ahí sale otro con replay).
   *  Las clases del resaltado quedan hasta el próximo momento: cada animación corre una sola vez
   *  (si se quitaran, la hora volvía a rodar al sacar la clase). */
  live: boolean;
  /** Reproducido al volver a la página (no en el momento en que pasó). */
  replay: boolean;
};

/** due = recoger, se cumplió la hora prometida sin que tocaran Listo. */
const RANK: Record<MomentStage, number> = { pending: 0, fresh: 1, due: 2, ready: 3, on_the_way: 4, at_door: 5, done: 6 };
/** Lo que el recuadro resalta (titular y bajada suben) en cada momento. */
export const MOMENT_HEAD: ReadonlySet<MomentName> = new Set(['fresh', 'due', 'ready', 'on_the_way', 'at_door', 'done']);

// ───────────── Sonido: generado en el teléfono con Web Audio (sin archivos) ─────────────
type Sfx = 'accept' | 'plus5' | 'ready' | 'soft' | 'way' | 'done';
type WinAudio = Window & { webkitAudioContext?: typeof AudioContext };
/** Safari 17+ (iPhone): tipo de sesión de audio. Sin tocarlo vale "ambient" y el iPhone en silencio
 *  calla todo el Web Audio (WebKit 237322). */
type NavAudio = Navigator & { audioSession?: { type: string } };
let ac: AudioContext | null = null;
let master: GainNode | null = null;
/** El cliente quiere sonido (tocó el botón o la página y no lo apagó). */
let wanted = false;
/** Sonar al quedar habilitado: la confirmación del botón. */
let confirmPending = false;
/** Un momento que no pudo sonar porque el audio estaba parado (iPhone al desbloquear): suena con el
 *  toque que lo vuelve a habilitar, en vez de la confirmación. Se borra si el pedido ya no está en
 *  ese momento (el Counter deshizo "Listo", se canceló) o si pasó mucho. */
let missed: { n: Sfx; m: MomentName | null; at: number } | null = null;
/** Etapa que muestra la página ahora (null = sin seguimiento montado). */
let liveStage: MomentStage | null = null;
/** "Probar sonido" del diagnóstico (cuándo se tocó): suena si el audio corre en los 5 s siguientes, sin tocar lo perdido. */
let testPending = 0;
/** "+5", "más rápido" y "aceptado" dejan de decir algo pronto; "listo" y "en la puerta" no. */
const missedTtl = (m: MomentName | null) => (m === 'plus5' || m === 'faster' || m === 'fresh' ? 2 * 60_000 : 10 * 60_000);
/** ¿El pedido sigue en el momento `m`? (+5 y "más rápido" pasan mientras se prepara.) */
const stillAt = (m: MomentName, st: MomentStage | null) => (m === 'plus5' || m === 'faster' ? st === 'fresh' : st === m);
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

// Diagnóstico (?diag=1 en la página del pedido): lo último que pasó con el sonido.
const diagLog: string[] = [];
function diag(s: string) {
  const d = new Date();
  diagLog.unshift(`${d.toTimeString().slice(0, 8)} ${s}`);
  diagLog.length = Math.min(diagLog.length, 10);
}
/** Solo con permiso explícito (tocó "Activar sonido", ahora o en una visita anterior): Safari trata
 *  la página como reproductor y suena aunque el iPhone esté en silencio. Un toque cualquiera en la
 *  página habilita el sonido pero respeta el modo silencio. No verificado en iPhone real: si
 *  "playback" corta la música de otra app mientras el audio está activo. */
function setSession(type: 'playback' | 'auto') {
  try {
    const s = (navigator as NavAudio).audioSession;
    if (s && s.type !== type) { s.type = type; diag(`sesión ${type}`); }
  } catch (e) { diag(`sesión error ${String(e)}`); }
}
/** Ya suena: la prueba del diagnóstico, el momento perdido (si sigue vigente) o la confirmación del botón. */
function onRunning() {
  if (!isOn()) return;
  if (testPending) {
    const t = testPending;
    testPending = 0;
    if (Date.now() - t < 5000) { playSfx('ready'); return; }
  }
  const m = missed;
  missed = null;
  if (m && Date.now() - m.at < missedTtl(m.m) && (!m.m || stillAt(m.m, liveStage))) {
    confirmPending = false; playSfx(m.n); diag(`suena lo perdido: ${m.n}`); return;
  }
  if (confirmPending) { confirmPending = false; playSfx('accept'); }
}
/** "Con sonido" solo si de verdad suena: en iPhone el audio puede seguir suspendido tras un toque
 *  que no cuenta (el final de un scroll) o al volver de segundo plano; ahí el botón vuelve a
 *  decir "Activar sonido" y el próximo toque lo habilita otra vez. */
const isOn = () => wanted && ac?.state === 'running';
const PREF = 'menius-tracker-sound';
const readPref = () => { try { return localStorage.getItem(PREF); } catch { return null; } };
const writePref = (v: '0' | '1') => { try { localStorage.setItem(PREF, v); } catch { /* modo privado */ } };

/** Tiene que correr dentro de un toque (iPhone no deja sonar sin uno). */
function unlock() {
  wanted = true;
  if (readPref() === '1') setSession('playback');
  try {
    if (!ac) {
      const Ctx = window.AudioContext ?? (window as WinAudio).webkitAudioContext;
      if (!Ctx) { diag('sin Web Audio'); return; }
      ac = new Ctx();
      master = ac.createGain();
      master.gain.value = 0.9;
      master.connect(ac.createDynamicsCompressor()).connect(ac.destination);
      ac.onstatechange = () => {
        diag(`audio ${ac?.state}`);
        onRunning();
        emit();
      };
      diag(`audio creado: ${ac.state}`);
    }
    if (ac.state !== 'running') {
      ac.resume().catch((e) => { diag(`resume rechazado ${String(e)}`); /* sin gesto válido: se reintenta en el próximo toque */ });
    } else onRunning();
  } catch (e) { diag(`error ${String(e)}`); /* sin audio */ }
  emit();
}

function tone(f: number, t0: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  if (!ac || !master) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}
/** Campana de diner: la nota y sus parciales, que se apagan a distinto ritmo. */
function bell(f: number, t0: number, gain: number) {
  ([[1, 1, 1.5], [2.32, 0.45, 0.8], [4.25, 0.25, 0.45], [6.63, 0.12, 0.25]] as const)
    .forEach(([r, a, d]) => tone(f * r, t0, d, gain * a));
}
const SFX: Record<Sfx, (t: number) => void> = {
  // Aceptado: dos notas que suben, suaves.
  accept: (t) => { tone(880, t, 0.5, 0.2); tone(1318.5, t + 0.12, 0.7, 0.18); },
  // Más tiempo: dos notas que bajan, bajito (es información, no alarma).
  plus5: (t) => { tone(659.25, t, 0.35, 0.13, 'triangle'); tone(554.37, t + 0.15, 0.5, 0.11, 'triangle'); },
  // Listo para recoger / en la puerta: "ding ding".
  ready: (t) => { bell(1568, t, 0.2); bell(1568, t + 0.24, 0.17); },
  // Delivery listo / recoger "ya debería estar": un solo "ding" suave (nadie confirmó la bolsa).
  soft: (t) => { bell(1318.5, t, 0.11); },
  // En camino: dos notas rápidas que suben.
  way: (t) => { tone(587.33, t, 0.22, 0.14, 'triangle'); tone(880, t + 0.11, 0.55, 0.15, 'triangle'); },
  // Cierre: tres notas que suben.
  done: (t) => { tone(784, t, 0.4, 0.14); tone(987.77, t + 0.1, 0.45, 0.13); tone(1174.66, t + 0.2, 0.8, 0.13); },
};
function playSfx(n: Sfx, m: MomentName | null = null) {
  if (!ac || !wanted) return;
  // Suspendido (iPhone al volver): no se programa (con el reloj parado se acumulaban y sonaban
  // varios juntos al reanudar). Queda guardado y suena apenas el audio vuelve (Android solo,
  // iPhone con el próximo toque).
  if (ac.state !== 'running') { missed = { n, m, at: Date.now() }; diag(`${n} guardado (audio ${ac.state})`); ac.resume().catch(() => {}); return; }
  try { SFX[n](ac.currentTime + 0.03); diag(`suena ${n}`); } catch (e) { diag(`error ${String(e)}`); /* sin audio */ }
}

export function toggleTrackerSound() {
  if (isOn()) {
    wanted = false; confirmPending = false; missed = null; writePref('0'); diag('apagado');
    // Apagado de verdad: el audio se para y el iPhone vuelve a respetar el modo silencio.
    ac?.suspend().catch(() => {});
    setSession('auto');
    emit();
    return;
  }
  writePref('1');
  confirmPending = true;
  unlock();
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useTrackerSoundOn(): boolean {
  return useSyncExternalStore(subscribe, isOn, () => false);
}

const SFX_OF: Record<MomentName, Sfx> = { fresh: 'accept', plus5: 'plus5', faster: 'accept', due: 'soft', ready: 'ready', on_the_way: 'way', at_door: 'ready', done: 'done' };
// Solo Android: el iPhone no vibra desde una página web.
const BUZZ_OF: Record<MomentName, number[]> = { fresh: [40], plus5: [30], faster: [30], due: [40], ready: [90, 70, 90], on_the_way: [40, 60, 40], at_door: [90, 70, 90], done: [40] };

function playMoment(name: MomentName, delivery: boolean) {
  // Delivery "listo": la campana grande se guarda para la puerta.
  const soft = delivery && name === 'ready';
  playSfx(soft ? 'soft' : SFX_OF[name], name);
  // Sonido apagado = tampoco vibra.
  if (wanted) try { navigator.vibrate?.(soft ? [40] : BUZZ_OF[name]); } catch { /* sin vibración */ }
}

// ───────────── El que decide cuándo hay un momento ─────────────
export function TrackerMoments({ stage, delivery, tone: etaTone, adj, title, fetchedAt, children }: {
  /** null = sin momentos (mesa, cancelado, esperando el pago). */
  stage: MomentStage | null;
  delivery: boolean;
  tone: EtaTone;
  /** Último ajuste de hora del Counter (+5 / −5). */
  adj: { at: number; delta: number } | null;
  /** Título de la pestaña (null = el de siempre). */
  title: string | null;
  /** Cuándo llegó el último dato del servidor: al volver, el momento guardado espera a esa respuesta. */
  fetchedAt: number | null;
  children: (m: { moment: Moment | null; soundOn: boolean; toggleSound: () => void }) => ReactNode;
}) {
  const adjAt = adj?.at ?? null;
  const [seen, setSeen] = useState({ stage, adjAt, tone: etaTone });
  const [moment, setMoment] = useState<Moment | null>(null);
  // Durante el dibujo (no en un efecto): el resaltado sale en el MISMO cuadro que el estado nuevo.
  if (seen.stage !== stage || seen.adjAt !== adjAt || seen.tone !== etaTone) {
    let name: MomentName | null = null;
    if (stage && seen.stage && stage !== seen.stage && RANK[stage] > RANK[seen.stage] && stage !== 'pending') {
      name = stage;
    // También si la etapa bajó con el ajuste: +5 con "ya debería estar listo" vuelve a "preparando".
    } else if (stage && adj && adjAt !== seen.adjAt && adj.delta !== 0) {
      name = adj.delta > 0 ? 'plus5' : 'faster';
    }
    setSeen({ stage, adjAt, tone: etaTone });
    if (name) {
      setMoment({
        name, seq: (moment?.seq ?? 0) + 1, prevTone: seen.tone, replay: false,
        live: typeof document !== 'undefined' && document.visibilityState === 'visible',
      });
    }
  }

  // Sonido + vibración al verse; si no estaba mirando, se guarda para cuando vuelva.
  const queued = useRef<Moment | null>(null);
  /** Volvió a la página con un momento guardado: espera la primera respuesta del servidor. */
  const back = useRef<{ q: Moment; at: number } | null>(null);
  const replayT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stageRef = useRef(stage);
  const seq = moment?.seq ?? 0;
  const live = moment?.live ?? false;
  const name = moment?.name ?? null;
  useEffect(() => { stageRef.current = stage; });
  // Lo perdido solo suena si el pedido sigue en ese momento.
  useEffect(() => {
    liveStage = stage;
    if (missed?.m && !stillAt(missed.m, stage)) { diag(`descartado ${missed.n} (etapa ${stage ?? '—'})`); missed = null; }
  }, [stage]);
  useEffect(() => () => { liveStage = null; missed = null; }, []);
  useEffect(() => {
    if (!seq || !name) return;
    if (!live) {
      if (moment && !moment.replay) queued.current = moment;
      return;
    }
    if (!moment?.replay) {
      // Llegó un cambio nuevo mirando: lo guardado ya es viejo.
      queued.current = null;
      back.current = null;
      clearTimeout(replayT.current);
    }
    playMoment(name, delivery);
  // Solo al cambiar de momento (no en cada dibujo del seguimiento).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, live]);

  const replay = useRef<() => void>(() => {});
  useEffect(() => {
    replay.current = () => {
      const b = back.current;
      back.current = null;
      clearTimeout(replayT.current);
      if (!b) return;
      const { q } = b;
      // Si mientras no miraba el pedido cambió a otra cosa (el Counter deshizo "Listo"), no se repite.
      if (!stillAt(q.name, stageRef.current)) return;
      // Sin barrido de color: la página ya muestra el color nuevo; volver al anterior parecía un retroceso.
      replayT.current = setTimeout(() => setMoment((m) => ({ ...q, prevTone: null, seq: (m?.seq ?? q.seq) + 1, live: true, replay: true })), 250);
    };
  });
  // Llegó la respuesta del servidor después de volver: si no trajo un cambio nuevo, se repite el guardado.
  useEffect(() => {
    if (back.current && fetchedAt != null && fetchedAt >= back.current.at) replay.current();
  }, [fetchedAt]);
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      // Android reanuda el audio solo; iPhone necesita un toque (el botón vuelve a "Activar sonido").
      if (wanted && ac && ac.state !== 'running') ac.resume().catch(() => {});
      if (!queued.current) return;
      back.current = { q: queued.current, at: Date.now() };
      queued.current = null;
      clearTimeout(replayT.current);
      // Sin respuesta en 1,5 s (sin señal): se repite igual.
      replayT.current = setTimeout(() => replay.current(), 1500);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); clearTimeout(replayT.current); };
  }, []);

  // El primer toque en cualquier parte de la página habilita el sonido (iPhone lo exige),
  // salvo que el cliente lo haya apagado. Queda escuchando hasta que suena de verdad.
  const on = useTrackerSoundOn();
  useEffect(() => {
    if (!stage || stage === 'done' || on) return;
    const onTap = (e: Event) => {
      if (readPref() === '0' && !wanted) return;
      if ((e.target as Element | null)?.closest?.('[data-tracker-sound]')) return;
      unlock();
    };
    const evs = ['pointerup', 'touchend', 'keydown'];
    evs.forEach((t) => document.addEventListener(t, onTap, true));
    return () => evs.forEach((t) => document.removeEventListener(t, onTap, true));
  }, [stage, on]);

  // Título de la pestaña: avisa aunque el cliente esté en otra pestaña.
  const origTitle = useRef<string | null>(null);
  const lastSet = useRef<string | null>(null);
  useEffect(() => {
    if (!title) return;
    if (origTitle.current == null) origTitle.current = document.title;
    document.title = title;
    lastSet.current = title;
  }, [title]);
  // Al salir: solo si el título sigue siendo el nuestro (si no, la página nueva ya puso el suyo).
  useEffect(() => () => {
    if (origTitle.current != null && document.title === lastSet.current) document.title = origTitle.current;
  }, []);

  return <>{children({ moment, soundOn: on, toggleSound: toggleTrackerSound })}<SoundDiag /></>;
}

const noSub = () => () => {};
/** ?diag=1: estado del sonido en el teléfono del cliente (una captura dice qué falla). */
function SoundDiag() {
  const asked = useSyncExternalStore(noSub, () => new URLSearchParams(window.location.search).get('diag') === '1', () => false);
  const [closed, setClosed] = useState(false);
  const show = asked && !closed;
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!show) return;
    const t = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [show]);
  if (!show) return null;
  const nav = navigator as NavAudio & { userActivation?: { hasBeenActive: boolean } };
  const rows: [string, string][] = [
    ['equipo', navigator.userAgent.replace(/^Mozilla\/5\.0 /, '')],
    ['sesión', nav.audioSession ? nav.audioSession.type : 'no existe'],
    ['audio', ac ? ac.state : 'sin crear'],
    ['quiere', `${wanted ? 'sí' : 'no'} · pref ${readPref() ?? '—'}`],
    ['vibra', 'vibrate' in navigator ? 'sí' : 'no'],
    ['toque', nav.userActivation ? (nav.userActivation.hasBeenActive ? 'sí' : 'no') : '—'],
    ['pendiente', missed ? missed.n : '—'],
  ];
  return (
    <div data-tracker-sound style={{ position: 'fixed', left: 8, right: 8, bottom: 'max(8px, env(safe-area-inset-bottom))', zIndex: 9999, background: 'rgba(17,17,17,.92)', color: '#fff', font: '11px/1.35 ui-monospace,Menlo,monospace', padding: '8px 10px', borderRadius: 10, maxHeight: '45vh', overflow: 'auto' }}>
      <button type="button" aria-label="Cerrar" onClick={() => setClosed(true)} style={{ position: 'sticky', top: 0, float: 'right', width: 44, height: 44, margin: '-8px -10px 0 0', color: '#fff', font: '22px/1 system-ui,sans-serif', background: 'transparent' }}>×</button>
      {rows.map(([k, v]) => <div key={k}><b>{k}:</b> {v}</div>)}
      <button type="button" onClick={() => { testPending = Date.now(); unlock(); }} style={{ margin: '6px 0', minHeight: 44, padding: '6px 14px', borderRadius: 8, background: '#fff', color: '#111', fontWeight: 700 }}>Probar sonido</button>
      {diagLog.map((l, i) => <div key={i} style={{ opacity: 0.8 }}>{l}</div>)}
    </div>
  );
}

const BELL = <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />;
const BELL_OFF = <path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20" />;
/** Botón de sonido junto a "En vivo": en iPhone el sonido necesita un toque previo. */
export function SoundPill({ on, onToggle, en, className }: { on: boolean; onToggle: () => void; en: boolean; className: string }) {
  return (
    <button type="button" data-tracker-sound className={className} aria-pressed={on} onClick={onToggle}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{on ? BELL : BELL_OFF}</svg>
      {on ? (en ? 'Sound on' : 'Con sonido') : (en ? 'Tap for sound' : 'Activar sonido')}
    </button>
  );
}
