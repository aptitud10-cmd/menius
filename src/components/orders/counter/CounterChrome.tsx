'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, CalendarClock, Clock3, History, Map as MapIcon, Palette, Settings, Sun, X } from 'lucide-react';
import type { Order } from '@/types';
import { C, RAISED, type CounterText } from './ui';
import { BUSY_CHOICES } from '@/lib/busy-mode';
import { inTimeZone, type HoursStatus } from '@/lib/orders/business-hours';
import { OrderCard, type PrimaryKind } from './CounterBoard';

export type StoreState =
  | { kind: 'offline' }
  | { kind: 'reconnecting' }
  | { kind: 'paused'; minsLeft: number; missed?: boolean }
  | { kind: 'closed'; opens: string | null }
  | { kind: 'busy'; extra: number }
  | { kind: 'open'; line?: string | null };

/**
 * Horario de hoy en palabras para el Counter: "11:59 p. m." / "mañana a las 7:00 a. m.".
 * `status` = hoursStatus() (lib/orders/business-hours), en la zona del restaurante.
 */
export function hoursText(status: HoursStatus | null, T: CounterText, timeZone: string, now: Date = new Date()):
  { open: true; line: string | null } | { open: false; opens: string | null; opensShort: string | null } | null {
  if (!status) return null;
  const fmt = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString(T.locale, { hour: 'numeric', minute: '2-digit' });
  };
  // 23:59 / 00:00 = "medianoche": "until 11:59 PM" / "opens tomorrow at 12:00 AM" se leían al revés.
  const midnight = (hhmm: string) => hhmm === '23:59' || hhmm === '00:00';
  if (status.open) {
    const c = status.closesAt;
    return { open: true, line: status.fullDay ? T.open24h : c ? (midnight(c) ? T.openUntilMidnight : T.openUntil(fmt(c))) : null };
  }
  const o = status.opensAt;
  if (!o) return { open: false, opens: null, opensShort: null };
  const t = fmt(o.time);
  // Hoy, o a las 00:00 de mañana (= esta medianoche).
  if (o.daysAhead === 0 || (o.daysAhead === 1 && o.time === '00:00')) {
    const when = o.time === '00:00' ? T.atMidnight : T.opensToday(t);
    return { open: false, opens: when, opensShort: when };
  }
  let local: Date;
  try {
    local = inTimeZone(now, timeZone);
  } catch {
    return { open: false, opens: null, opensShort: null };
  }
  const date = new Date(local.getFullYear(), local.getMonth(), local.getDate() + o.daysAhead);
  // Píldora: corto ("Wed 7:00 AM"); hoja: largo ("tomorrow at 7:00 AM" / "Wednesday at …").
  const short = `${date.toLocaleDateString(T.locale, { weekday: 'short' }).replace(/\.$/, '')} ${t}`;
  if (o.daysAhead === 1) return { open: false, opens: T.opensTomorrow(t), opensShort: short };
  return { open: false, opens: T.opensOn(date.toLocaleDateString(T.locale, { weekday: 'long' }), t), opensShort: short };
}

export function StatusPill({ state, T, onClick }: { state: StoreState; T: CounterText; onClick: () => void }) {
  // Abierto = gris tranquilo con el punto verde. Pausado/ocupado = aviso suave.
  // Sin conexión es el único caso en que la píldora grita.
  const look = {
    offline: { bg: C.critical, fg: C.onCritical, dot: C.onCritical, text: T.offline },
    reconnecting: { bg: C.warnBg, fg: C.warnText, dot: C.warnBar, text: T.reconnecting },
    paused: { bg: C.warnBg, fg: C.warnText, dot: C.warnBar, text: state.kind === 'paused' ? (state.missed ? T.pausedMissed : T.paused(state.minsLeft)) : '' },
    busy: { bg: C.warnBg, fg: C.warnText, dot: C.warnBar, text: state.kind === 'busy' ? T.busy(state.extra) : '' },
    // Fuera de horario: gris (no es un problema), con cuándo abre.
    closed: { bg: 'transparent', fg: C.ink, dot: C.sub, text: state.kind === 'closed' ? (state.opens ? T.closedOpens(state.opens) : T.closedShort) : '' },
    open: { bg: 'transparent', fg: C.ink, dot: C.status, text: state.kind === 'open' && state.line ? state.line : T.receiving },
  }[state.kind];
  return (
    <button type="button" onClick={onClick}
      className={`h-11 flex-none sm:flex-initial min-w-0 rounded-full inline-flex items-center gap-2 text-[15px] whitespace-nowrap ${state.kind === 'open' || state.kind === 'closed' ? 'px-2 font-normal' : 'pl-3.5 pr-4 font-medium'}`}
      style={{ background: look.bg, color: look.fg }}>
      <span className="flex-none w-2 h-2 rounded-full" style={{ background: look.dot }} />
      {state.kind === 'open' || state.kind === 'closed' ? (
        <>
          <span className="md:hidden">{state.kind === 'open' ? T.receivingShort : T.closedShort}</span>
          <span className="hidden md:inline truncate">{look.text}</span>
        </>
      ) : (
        <span className="truncate">{look.text}</span>
      )}
    </button>
  );
}

export type CounterViewMode = 'board' | 'scheduled' | 'history' | 'today' | 'menu' | 'map';

export function CounterTopBar({
  T, restaurantName, state, view, scheduledCount, onStatus, onView, onMenu, onCustomize, showToday, driversOut = 0, settingsAlert = false,
}: {
  T: CounterText; restaurantName: string; state: StoreState; view: CounterViewMode; scheduledCount: number;
  /** Repartidores en la calle: con uno o más aparece "Mapa" (vista Repartidores afuera). */
  driversOut?: number;
  onStatus: () => void; onView: (v: CounterViewMode) => void; onMenu: () => void;
  /** Sonido, colores y volumen (panel lateral). */
  onCustomize?: () => void;
  /** Pestaña "Hoy" (sopas y especiales del día): solo si la tienda tiene platos del día. */
  showToday?: boolean;
  /** Algo mal en la tablet (volumen bajo, sin internet…): punto naranja en Ajustes. */
  settingsAlert?: boolean;
}) {
  // En celular y tablet vertical los botones son solo ícono (48 px); el nombre
  // de la tienda sale desde 768 px: antes no cabían y "Menú" quedaba cortado fuera de la pantalla.
  // Botones de texto con ícono, sin pastilla (estilo "fino", 2026-12-17); la vista abierta, en gris.
  const btn = 'flex-none h-11 min-w-11 px-2.5 xl:px-3 rounded-lg inline-flex items-center justify-center gap-2 font-medium text-[15px] whitespace-nowrap';
  const idle = { color: C.ink };
  const active = { background: C.fill, color: C.ink };
  return (
    // Bajo 640 px, si los botones no entran (pestaña abierta + Programados + Hoy), la barra se desliza
    // de costado en vez de encimar la píldora con los botones.
    <header className="flex-none flex items-center gap-1.5 sm:gap-2 px-3 sm:px-5 min-h-[64px] max-sm:overflow-x-auto scrollbar-none" style={{ background: C.surface, boxShadow: `inset 0 -1px 0 ${C.cardEdge}`, paddingTop: 'env(safe-area-inset-top)' }}>
      {view !== 'board' ? (
        <button type="button" onClick={() => onView('board')} className={btn} style={idle} aria-label={T.backToBoard}>
          <ArrowLeft className="w-5 h-5" strokeWidth={1.8} /> <span className="hidden md:inline">{T.backToBoard}</span>
        </button>
      ) : (
        <span className="hidden md:inline font-semibold text-[17px] tracking-[-0.01em] truncate max-w-[260px] mr-1" style={{ color: C.ink }}>{restaurantName}</span>
      )}
      <StatusPill state={state} T={T} onClick={onStatus} />
      <span className="flex-1 min-w-0" />
      <Clock locale={T.locale} />
      {(driversOut > 0 || view === 'map') && (
        // Lo único "en vivo" de la barra: el número va en una bolita oscura (maqueta 2026-12-17).
        <button type="button" onClick={() => onView('map')} className={btn} aria-label={`${T.mapTab} ${driversOut}`}
          style={view === 'map' ? active : idle}>
          <MapIcon className="w-5 h-5" strokeWidth={1.8} />
          <span className="hidden xl:inline">{T.mapTab}</span>
          {driversOut > 0 && (
            <span className="tabular-nums min-w-[22px] h-[22px] px-1.5 rounded-full text-[13px] font-semibold inline-flex items-center justify-center"
              style={{ background: C.inverse, color: C.onInverse }}>{driversOut}</span>
          )}
        </button>
      )}
      {(scheduledCount > 0 || view === 'scheduled') && (
        <button type="button" onClick={() => onView('scheduled')} className={btn} aria-label={`${T.scheduled} ${scheduledCount}`}
          style={view === 'scheduled' ? active : idle}>
          <CalendarClock className="w-5 h-5" strokeWidth={1.8} />
          <span className="hidden xl:inline">{T.scheduled}</span>
          <span className="tabular-nums font-normal" style={{ color: C.sub }}>{scheduledCount}</span>
        </button>
      )}
      {showToday && (
        <button type="button" onClick={() => onView('today')} className={btn} aria-label={T.locale.startsWith('en') ? 'Today' : 'Hoy'}
          style={view === 'today' ? active : idle}>
          <Sun className="w-5 h-5" strokeWidth={1.8} /> <span className="hidden xl:inline">{T.locale.startsWith('en') ? 'Today' : 'Hoy'}</span>
        </button>
      )}
      {/* Menú: marcar "se acabó" a pantalla completa (antes era una caja de 256 px en el panel lateral). */}
      <button type="button" onClick={() => onView('menu')} className={btn} aria-label={T.menuTab}
        style={view === 'menu' ? active : idle}>
        <BookOpen className="w-5 h-5" strokeWidth={1.8} /> <span className="hidden xl:inline">{T.menuTab}</span>
      </button>
      <button type="button" onClick={() => onView('history')} className={btn} aria-label={T.history}
        style={view === 'history' ? active : idle}>
        <History className="w-5 h-5" strokeWidth={1.8} /> <span className="hidden xl:inline">{T.history}</span>
      </button>
      {onCustomize && (
        <button type="button" onClick={onCustomize} className={btn} style={idle} aria-label={T.customize}>
          <Palette className="w-5 h-5" strokeWidth={1.8} /> <span className="hidden xl:inline">{T.customize}</span>
        </button>
      )}
      {/* Era "Menú" con hamburguesa; ahora "Menú" es la carta, y esto es el panel de ajustes. */}
      <button type="button" onClick={onMenu} className={btn} style={idle} aria-label={T.settings}>
        <span className="relative inline-flex">
          <Settings className="w-5 h-5" strokeWidth={1.8} />
          {settingsAlert && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full" style={{ background: C.warnBar, boxShadow: `0 0 0 2px ${C.surface}` }} aria-hidden />
          )}
        </span>
        <span className="hidden xl:inline">{T.settings}</span>
      </button>
    </header>
  );
}

/**
 * Hora y fecha. La app Android corre en pantalla completa (sin la barra de
 * Android), así que sin esto la tablet no muestra la hora en ningún lado.
 * Arranca vacío y se llena en el cliente: la hora del servidor no coincide.
 */
function Clock({ locale }: { locale: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  if (!now) return null;
  return (
    // En celular no entra junto a la píldora y los botones (se montaba sobre "Open").
    // Desde 600 px sí: una tablet Android de 8" en vertical, donde el APK corre sin la barra del sistema.
    <span className="hidden min-[600px]:flex flex-none items-baseline gap-2 mr-1 sm:mr-2 tabular-nums whitespace-nowrap" style={{ color: C.ink }}>
      <span className="font-medium text-[17px] tracking-[-0.01em]">
        {now.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}
      </span>
      <span className="hidden lg:inline text-[15px]" style={{ color: C.sub }}>
        {now.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })}
      </span>
    </span>
  );
}

/** Banda fija mientras el modo demo está activo (los pedidos son de mentira). */
export function DemoBanner({ T, onExit }: { T: CounterText; onExit: () => void }) {
  return (
    <div role="status" className="fixed top-0 inset-x-0 z-70 flex items-center justify-center gap-3 px-4 font-semibold text-[16px]"
      style={{ background: C.inverse, color: C.onInverse, height: 'calc(48px + env(safe-area-inset-top))', paddingTop: 'env(safe-area-inset-top)' }}>
      <span>{T.demoBanner}</span>
      <button type="button" onClick={onExit} className="h-10 px-4 rounded-full font-semibold"
        style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)' }}>
        {T.demoExit}
      </button>
    </div>
  );
}

/** Estado de la tienda (como la píldora "Open" de Uber): Ocupado y Pausar en un solo lugar. */
export function StoreStatusSheet({
  T, isPaused, pauseLeft, pausedMissed, busyExtra, busyUntil, hours, onBusy, onPause, onResume, onClose,
}: {
  T: CounterText; isPaused: boolean; pauseLeft: number; busyExtra: number;
  /** Horario de hoy (hoursText). null = la tienda no cargó horario. */
  hours?: ReturnType<typeof hoursText>;
  /** La pausó el sistema porque un pedido no se aceptó en 15 min. */
  pausedMissed?: boolean;
  /** ms epoch en que se apaga solo el modo ocupado (null si está en normal). */
  busyUntil?: number | null;
  onBusy: (m: number) => void; onPause: (mins: number) => void; onResume: () => void; onClose: () => void;
}) {
  const opt = 'h-14 rounded-xl font-semibold text-[17px]';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={T.storeStatus}>
      <button type="button" aria-label={T.close} className="absolute inset-0 cursor-default" style={{ background: C.scrim }} onClick={onClose} />
      <div className="relative w-full max-w-[520px] rounded-[28px] p-6 flex flex-col gap-5" style={RAISED}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[24px] font-bold tracking-[-0.02em]">{T.storeStatus}</h2>
            <p className="text-[16px] font-medium mt-0.5" style={{ color: isPaused ? C.amber : C.sub }}>
              {isPaused ? (pausedMissed ? T.autoPausedBanner : T.paused(pauseLeft))
                : hours && !hours.open ? T.closedBySchedule
                : busyExtra > 0
                  ? (busyUntil ? `${T.busy(busyExtra)} · ${T.busyEnds(new Date(busyUntil).toLocaleTimeString(T.locale, { hour: 'numeric', minute: '2-digit' }))}` : T.busy(busyExtra))
                  : T.storeOpen}
            </p>
            {hours && (hours.open ? hours.line : hours.opens) && (
              <p className="mt-1 inline-flex items-center gap-1.5 text-[15px]" style={{ color: C.sub }}>
                <Clock3 className="w-4 h-4 flex-none" strokeWidth={1.8} aria-hidden />
                {hours.open ? hours.line : T.opensLine(hours.opens ?? '')}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label={T.close} className="w-12 h-12 rounded-full inline-flex items-center justify-center" style={{ background: C.fill, color: C.ink }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <section className="flex flex-col gap-2">
          <h3 className="text-[15px] font-semibold" style={{ color: C.sub }}>{T.busyMode}</h3>
          {/* Control segmentado: pista gris, el elegido "levantado". */}
          <div role="radiogroup" aria-label={T.busyMode} className="grid grid-cols-5 gap-0.5 p-1 rounded-2xl" style={{ background: C.fill }}>
            {BUSY_CHOICES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={busyExtra === m} onClick={() => onBusy(m)}
                className="h-12 rounded-xl text-[17px] tabular-nums"
                style={busyExtra === m
                  ? { background: C.thumb, color: C.ink, boxShadow: C.thumbShadow, fontWeight: 700 }
                  : { color: C.ink, fontWeight: 500 }}>
                {m === 0 ? T.normal : `+${m}`}
              </button>
            ))}
          </div>
          <p className="text-[15px]" style={{ color: C.sub }}>{T.busyHint}</p>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-[15px] font-semibold" style={{ color: C.sub }}>{T.pauseOrders}</h3>
          {isPaused ? (
            <button type="button" onClick={onResume} className="h-16 rounded-2xl font-semibold text-[20px]" style={{ background: C.accent, color: C.onAccent }}>
              {T.resume}
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {[{ v: 30, l: T.min(30) }, { v: 60, l: T.hours(1) }, { v: 120, l: T.hours(2) }, { v: 9999, l: T.untilTomorrow }].map((o) => (
                <button key={o.v} type="button" onClick={() => onPause(o.v)} className={opt} style={{ background: C.fill, color: C.ink }}>
                  {o.l}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** Programados / Historial: la misma tarjeta del tablero, en una grilla. */
export function OrdersListView({
  T, currency, orders, mode, busyIds, acceptMinsFor, onOpen, onPrimary, history,
}: {
  T: CounterText; currency: string; orders: Order[]; mode: 'scheduled' | 'history';
  busyIds: Set<string>; acceptMinsFor: (o: Order) => number;
  onOpen: (o: Order) => void; onPrimary: (o: Order, kind: PrimaryKind) => void;
  /** Historial por día: Hoy, Ayer y 5 más (Uber solo deja ver el día). */
  history?: {
    days: string[]; selected: number; onSelect: (i: number) => void;
    state: 'loading' | 'error' | 'ready'; summary: string | null; truncated: boolean; onRetry: () => void;
  };
}) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return orders;
    return orders.filter((o) => (o.customer_name ?? '').toLowerCase().includes(s) || (o.order_number ?? '').toLowerCase().includes(s));
  }, [orders, q]);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 px-4 min-[880px]:px-5 pt-2" style={{ background: C.bg }}>
      <div className="flex items-center gap-3">
        <h2 className="text-[24px] font-bold tracking-[-0.02em]" style={{ color: C.ink }}>{mode === 'scheduled' ? T.scheduled : T.history}</h2>
        {mode === 'history' && (
          <input
            id="counter-history-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={T.search}
            className="ml-auto h-12 w-full max-w-[360px] rounded-xl px-4 text-[16px] outline-hidden focus:ring-2"
            style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}
          />
        )}
      </div>
      {history && (
        <div className="flex flex-col gap-2">
          <div role="tablist" aria-label={T.history} className="-mx-4 min-[880px]:-mx-5 px-4 min-[880px]:px-5 flex gap-2 overflow-x-auto scrollbar-none">
            {history.days.map((label, i) => {
              const on = i === history.selected;
              return (
                <button key={i} type="button" role="tab" aria-selected={on} onClick={() => history.onSelect(i)}
                  className="flex-none h-11 px-4 rounded-full text-[15px] whitespace-nowrap first-letter:uppercase"
                  style={on
                    ? { background: C.inverse, color: C.onInverse, fontWeight: 600 }
                    : { background: C.surface, color: C.ink, fontWeight: 500, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
                  {label}
                </button>
              );
            })}
          </div>
          {history.summary && (
            <p className="text-[15px] tabular-nums" style={{ color: C.sub }}>{history.summary}</p>
          )}
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4">
        {history && history.state === 'loading' ? (
          <p role="status" className="px-4 py-10 text-center text-[17px] font-medium" style={{ color: C.sub }}>{T.histLoading}</p>
        ) : history && history.state === 'error' ? (
          <div role="alert" className="px-4 py-10 flex flex-col items-center gap-3 text-center">
            <p className="text-[17px] font-medium" style={{ color: C.ink }}>{T.histFailed}</p>
            <button type="button" onClick={history.onRetry} className="h-12 px-5 rounded-xl font-semibold text-[16px]" style={{ background: C.fill, color: C.ink }}>
              {T.histRetry}
            </button>
          </div>
        ) : list.length === 0 ? (
          <p className="px-4 py-10 text-center text-[17px] font-medium" style={{ color: C.sub }}>
            {mode === 'scheduled' ? T.noScheduled : history && history.selected > 0 ? (q.trim() ? T.noHistory : T.histEmptyDay) : T.noHistory}
          </p>
        ) : (
          <div className="grid gap-3 grid-cols-1 min-[700px]:grid-cols-2 min-[1100px]:grid-cols-3">
            {list.map((o) => (
              <OrderCard key={o.id} order={o} T={T} currency={currency} acceptMins={acceptMinsFor(o)} busy={busyIds.has(o.id)}
                onOpen={() => onOpen(o)} onPrimary={(k) => onPrimary(o, k)} />
            ))}
          </div>
        )}
        {history?.truncated && history.state === 'ready' && (
          <p className="pt-4 text-center text-[14px]" style={{ color: C.sub }}>{T.histTruncated}</p>
        )}
      </div>
    </div>
  );
}

/** Aviso abajo a la izquierda, fuera de la zona de los botones principales. */
export function CounterToast({ text, tone, actionLabel, onAction }: {
  text: string; tone: 'ok' | 'error'; actionLabel?: string; onAction?: () => void;
}) {
  return (
    <div role="status" aria-live="polite"
      className="fixed z-60 left-4 bottom-4 max-w-[min(520px,calc(100vw-2rem))] rounded-2xl pl-5 pr-2 py-2 flex items-center gap-4 shadow-2xl"
      style={{ background: tone === 'error' ? C.critical : C.inverse, color: tone === 'error' ? C.onCritical : C.onInverse, marginBottom: 'env(safe-area-inset-bottom)' }}>
      <span className="text-[16px] font-semibold py-2">{text}</span>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="h-12 px-4 rounded-xl font-semibold text-[16px]" style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)' }}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
