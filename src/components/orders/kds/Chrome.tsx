'use client';

// Marco de la pantalla de cocina, copiado del Counter (CounterTopBar, StatusPill,
// cabecera de columna, CounterToast) con lo que la cocina necesita: estación,
// All Day, Próximos, "N tickets más" y las bandas de aviso.
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowLeft, ArrowRight, CalendarClock, Check, CircleCheck, Hand, History, Keyboard, List, RotateCcw, Settings,
  TriangleAlert, Volume2, VolumeX, WifiOff,
} from 'lucide-react';
import type { Order } from '@/types';
import { C, HeadButton, Key, KindLabel, SectionLabel, StationGlyph, BarButton, toneColor } from './ui';
import type { StationIcon, StationTone } from './model';
import type { KdsText } from './text';

export type PillState =
  | { kind: 'open' } | { kind: 'busy'; extra: number } | { kind: 'paused'; minsLeft: number }
  | { kind: 'offline' } | { kind: 'expired' };

/** Sin onClick es un <span> (puede ir dentro de otro botón, como en Ajustes). short: "Abierto". */
export function StatusPill({ state, T, onClick, connected, short }: { state: PillState; T: KdsText; onClick?: () => void; connected?: boolean; short?: boolean }) {
  const look = {
    open: { bg: C.fill, fg: C.ink, dot: C.status },
    busy: { bg: C.warnBg, fg: C.warnText, dot: C.warnBar },
    paused: { bg: C.warnBg, fg: C.warnText, dot: C.warnBar },
    offline: { bg: C.critical, fg: C.onCritical, dot: C.onCritical },
    expired: { bg: C.critical, fg: C.onCritical, dot: C.onCritical },
  }[state.kind];
  const text = state.kind === 'busy' ? T.busy(state.extra)
    : state.kind === 'paused' ? T.paused(state.minsLeft)
      : state.kind === 'offline' ? T.offline
        : state.kind === 'expired' ? T.expired : null;
  const body = (
    <>
      <span className="flex-none w-2.5 h-2.5 rounded-full" style={{ background: look.dot }} />
      {text ?? (connected ? T.connected : short ? T.receivingShort : (
        <>
          <span className="min-[880px]:hidden">{T.receivingShort}</span>
          <span className="max-[879px]:hidden">{T.receiving}</span>
        </>
      ))}
    </>
  );
  const cls = 'flex-none h-11 pl-4 pr-[18px] max-[479px]:pl-3 max-[479px]:pr-3.5 rounded-full inline-flex items-center gap-2.5 font-semibold text-[16px] whitespace-nowrap';
  if (!onClick) return <span className={cls} style={{ background: look.bg, color: look.fg }}>{body}</span>;
  return <button type="button" onClick={onClick} className={cls} style={{ background: look.bg, color: look.fg }}>{body}</button>;
}

export function ClockText({ now, locale }: { now: number; locale: string }) {
  const d = new Date(now);
  return (
    <span className="max-[599px]:hidden flex-none flex items-baseline gap-2 mr-2 whitespace-nowrap tabular-nums" style={{ color: C.ink }}>
      <span className="font-bold text-[22px] tracking-[-0.015em]">{d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}</span>
      <span className="max-[1023px]:hidden font-medium text-[16px]" style={{ color: C.sub }}>{d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
    </span>
  );
}

export interface StationChipInfo { name: string; tone: StationTone; icon: StationIcon }

export function TopBar({
  T, restaurantName, station, hasStations, pill, now, scheduledCount, view, soundEnabled,
  onStation, onStatus, onScheduled, onHistory, onSound, onSettings,
}: {
  T: KdsText; restaurantName: string; station: StationChipInfo | null; hasStations: boolean; pill: PillState; now: number;
  scheduledCount: number; view: 'board' | 'scheduled' | 'history'; soundEnabled: boolean;
  onStation: () => void; onStatus?: () => void; onScheduled: () => void; onHistory: () => void; onSound: () => void; onSettings: () => void;
}) {
  return (
    <header className="flex-none flex items-center gap-3 max-[479px]:gap-2 px-3 sm:px-5 min-h-[72px] [@media(max-height:500px)]:min-h-[56px] max-sm:overflow-x-auto"
      style={{ background: C.bg, paddingTop: 'env(safe-area-inset-top)', scrollbarWidth: 'none' }}>
      <span className="max-[639px]:hidden flex-none font-bold text-[22px] tracking-[-0.015em] truncate max-w-[260px] mr-1.5" style={{ color: C.ink }}>{restaurantName}</span>
      {station ? (
        <button type="button" onClick={onStation} className="flex-none h-11 pl-1.5 pr-4 rounded-full inline-flex items-center gap-2.5 font-semibold text-[16px] whitespace-nowrap active:scale-[.98]"
          style={{ background: C.fill, color: C.ink }}>
          <span className="w-8 h-8 rounded-full inline-flex items-center justify-center" style={{ background: toneColor(station.tone), color: '#fff' }}>
            <StationGlyph icon={station.icon} size={18} />
          </span>
          {station.name}
        </button>
      ) : hasStations ? (
        <button type="button" onClick={onStation} aria-label={T.allKitchen} className="flex-none h-11 pl-3.5 pr-4 max-[479px]:pr-3.5 rounded-full inline-flex items-center gap-2.5 font-semibold text-[16px] whitespace-nowrap active:scale-[.98]"
          style={{ background: C.fill, color: C.ink }}>
          <StationGlyph icon="all" size={20} />
          <span className="max-[1100px]:hidden">{T.allKitchen}</span>
          <span className="min-[1101px]:hidden max-[479px]:hidden">{T.allShort}</span>
        </button>
      ) : null}
      <StatusPill state={pill} T={T} onClick={onStatus} />
      <span className="flex-1 min-w-0" />
      <ClockText now={now} locale={T.locale} />
      {(scheduledCount > 0 || view === 'scheduled') && (
        <BarButton onClick={onScheduled} active={view === 'scheduled'} label={`${T.scheduled} ${scheduledCount}`}>
          <CalendarClock className="w-5 h-5" strokeWidth={2.2} aria-hidden />
          <span className="max-[1279px]:hidden">{T.scheduled}</span>
          <span className="tabular-nums">{scheduledCount}</span>
        </BarButton>
      )}
      <BarButton onClick={onHistory} active={view === 'history'} label={T.history}>
        <History className="w-5 h-5" strokeWidth={2.2} aria-hidden />
        <span className="max-[1279px]:hidden">{T.history}</span>
      </BarButton>
      <BarButton onClick={onSound} label={soundEnabled ? T.soundOn : T.soundOff} className="max-[879px]:hidden"
        style={soundEnabled ? undefined : { background: C.warnBg, color: C.warnText }}>
        {soundEnabled ? <Volume2 className="w-5 h-5" strokeWidth={2.2} aria-hidden /> : <VolumeX className="w-5 h-5" strokeWidth={2.2} aria-hidden />}
      </BarButton>
      <BarButton onClick={onSettings} label={T.settings}>
        <Settings className="w-5 h-5" strokeWidth={2.2} aria-hidden />
        <span className="max-[1279px]:hidden">{T.settings}</span>
      </BarButton>
    </header>
  );
}

/** Banda de aviso a todo el ancho (sin conexión / sesión vencida = roja; sin sonido = ámbar). */
export function Band({ tone, icon, title, sub, action, onAction }: {
  tone: 'crit' | 'warn'; icon: 'wifi' | 'alert' | 'sound'; title: string; sub?: string; action?: string; onAction?: () => void;
}) {
  const Icon = icon === 'wifi' ? WifiOff : icon === 'sound' ? VolumeX : TriangleAlert;
  const style = tone === 'crit'
    ? { background: C.critical, color: C.onCritical }
    : { background: C.warnBg, color: C.warnText, boxShadow: `inset 0 -1px 0 color-mix(in srgb, ${C.warnText} 25%, transparent)` };
  return (
    <div role="alert" className="flex-none flex items-center flex-wrap gap-x-3 px-5 py-1 min-h-11 text-[17px] font-bold" style={style}>
      <Icon className="w-6 h-6 flex-none" strokeWidth={2.4} aria-hidden />
      <span>{title}</span>
      {sub && <span className="text-[16px] font-medium opacity-95">· {sub}</span>}
      {action && onAction && (
        <button type="button" onClick={onAction} className="ml-auto flex-none h-9 px-[18px] rounded-[14px] text-[16px] font-semibold whitespace-nowrap"
          style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)', minHeight: 36 }}>
          {action}
        </button>
      )}
    </div>
  );
}

export function BoardHead({
  T, count, late, counterWaiting, counterHref, kbUsed, recallNum, allDayOpen, showAllDay, onRecall, onAllDay,
}: {
  T: KdsText; count: number; late: number; counterWaiting: number; counterHref: string | null; kbUsed: boolean;
  recallNum: string | null; allDayOpen: boolean; showAllDay: boolean; onRecall: () => void; onAllDay: () => void;
}) {
  const waiting = (
    <>
      <span className="min-w-7 h-7 px-2 rounded-full inline-flex items-center justify-center text-[16px] font-semibold tabular-nums" style={{ background: C.accent, color: C.onAccent }}>{counterWaiting}</span>
      <span className="max-[1439px]:hidden">{T.counterWaitingLong}</span>
      <span className="min-[1440px]:hidden">{T.counterWaitingShort}</span>
    </>
  );
  return (
    <div className="flex-none flex flex-wrap items-center gap-x-3 gap-y-2 max-[479px]:gap-x-2 pt-1 pb-2.5 pl-4 pr-3 min-h-[58px] [@media(max-height:500px)]:min-h-0 [@media(max-height:500px)]:pb-1.5">
      <h2 className="whitespace-nowrap text-[24px] max-[479px]:text-[21px] font-bold tracking-[-0.02em]" style={{ color: C.ink }}>{T.inKitchen}</h2>
      <span className="-ml-0.5 text-[24px] max-[479px]:text-[21px] font-medium tracking-[-0.02em] tabular-nums" style={{ color: C.sub }}>{count}</span>
      {late > 0 && (
        <span className="ml-1 inline-flex items-center gap-1.5 h-9 px-3 max-[479px]:h-8 max-[479px]:px-2.5 max-[479px]:text-[16px] rounded-full text-[18px] font-bold whitespace-nowrap tabular-nums" style={{ background: C.critical, color: C.onCritical }}>
          <TriangleAlert className="w-[18px] h-[18px]" strokeWidth={2.4} aria-hidden /> {T.lateCount(late)}
        </span>
      )}
      {counterWaiting > 0 && (counterHref ? (
        <Link href={counterHref} className="max-[767px]:hidden ml-1.5 inline-flex items-center gap-2 text-[16px] font-medium whitespace-nowrap" style={{ color: C.sub }}>{waiting}</Link>
      ) : (
        <span className="max-[767px]:hidden ml-1.5 inline-flex items-center gap-2 text-[16px] font-medium whitespace-nowrap" style={{ color: C.sub }}>{waiting}</span>
      ))}
      <span className="flex-1 min-w-0" />
      {kbUsed && (
        <span className="max-[879px]:hidden flex items-center gap-2.5 text-[16px] font-medium whitespace-nowrap" style={{ color: C.sub }}>
          <Keyboard className="w-5 h-5" strokeWidth={2.2} aria-hidden />
          <span className="min-[1200px]:hidden">{T.keyboard}</span>
          <span className="max-[1199px]:hidden contents">
            <Key>{T.kSpace}</Key>{T.kReady}<Key>← →</Key>{T.kMove}<Key>R</Key>{T.kRecall}
          </span>
        </span>
      )}
      {recallNum && (
        <HeadButton onClick={onRecall} label={`${T.recall} #${recallNum}`}>
          <RotateCcw className="w-5 h-5" strokeWidth={2.2} aria-hidden />
          <span className="max-[879px]:hidden">{T.recall}</span> #{recallNum}
        </HeadButton>
      )}
      {showAllDay && (
        <HeadButton onClick={onAllDay} active={allDayOpen} label={T.allDay}>
          <List className="w-5 h-5" strokeWidth={2.2} aria-hidden /> <span className="max-[599px]:hidden">{T.allDay}</span>
        </HeadButton>
      )}
    </div>
  );
}

/** All Day: panel a la derecha (desde 880 px) o franja de 3 columnas abajo. */
export function AllDayPanel({ T, rows, bottom, zoom = 1 }: { T: KdsText; rows: [string, number][]; bottom: boolean; zoom?: number }) {
  const total = rows.reduce((s, r) => s + r[1], 0);
  const z = zoom > 1 ? { zoom } : undefined;
  if (bottom) {
    const pad = (3 - (rows.length % 3)) % 3;
    return (
      <aside className="flex-none flex flex-col min-h-0 max-h-[30%]" style={z}>
        <SectionLabel className="px-1.5 pb-2.5">{T.allDay} <span style={{ color: C.ink }}>{total}</span></SectionLabel>
        <div className="grid grid-cols-3 gap-px rounded-[22px] overflow-y-auto min-h-0" style={{ background: C.line }}>
          {rows.map(([name, q]) => (
            <div key={name} className="min-h-[52px] flex items-center gap-3 px-3.5 py-2" style={{ background: C.surface }}>
              <span className="min-w-7 text-right text-[22px] font-bold tracking-[-0.015em] tabular-nums" style={{ color: C.ink }}>{q}</span>
              <span className="text-[18px] font-semibold leading-[1.25]" style={{ color: C.ink }}>{name}</span>
            </div>
          ))}
          {Array.from({ length: pad }, (_, i) => <div key={`pad-${i}`} style={{ background: C.surface }} />)}
        </div>
      </aside>
    );
  }
  return (
    // pb: la lista termina antes del pie ("N tickets más") y se desliza; no queda una fila cortada debajo.
    <aside className="flex-none w-[240px] flex flex-col min-h-0 pb-2" style={z}>
      <header className="flex items-baseline gap-2.5 px-1 pb-3">
        <h3 className="text-[24px] font-bold tracking-[-0.02em]" style={{ color: C.ink }}>{T.allDay}</h3>
        <span className="text-[24px] font-medium tabular-nums" style={{ color: C.sub }}>{total}</span>
      </header>
      <div className="rounded-[22px] overflow-y-auto overscroll-contain min-h-0 flex flex-col gap-px" style={{ background: C.line }}>
        {rows.map(([name, q]) => (
          <div key={name} className="flex-none min-h-[60px] flex items-center gap-3.5 px-4 py-2.5" style={{ background: C.surface }}>
            <span className="min-w-[34px] text-right text-[24px] font-bold tracking-[-0.015em] tabular-nums" style={{ color: C.ink }}>{q}</span>
            <span className="text-[18px] font-semibold leading-[1.25]" style={{ color: C.ink }}>{name}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}

export interface UpcomingRow { order: Order; title: string; showKind: boolean; table: string | null; num: string; fires: string; due: string; items: { qty: number; name: string }[] }

/** Próximos: los programados que todavía no entran a cocina. */
export function UpcomingPanel({ T, rows, bottom, zoom = 1 }: { T: KdsText; rows: UpcomingRow[]; bottom: boolean; zoom?: number }) {
  const z = zoom > 1 ? { zoom } : undefined;
  const list = (
    <div className={`rounded-[22px] overflow-y-auto min-h-0 gap-px ${bottom ? 'grid grid-cols-2' : 'flex flex-col'}`} style={{ background: C.line }}>
      {rows.map((r) => (
        <div key={r.order.id} className="px-5 pt-3.5 pb-4 flex flex-col gap-1.5" style={{ background: C.surface }}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-[20px] font-bold tracking-[-0.015em]" style={{ color: C.ink }}>{r.title}</span>
            <span className="flex-none text-[16px] font-semibold whitespace-nowrap tabular-nums" style={{ color: C.ink }}>{T.fires(r.fires)}</span>
          </div>
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[16px] font-medium" style={{ color: C.sub }}>
            {r.showKind && <KindLabel order={r.order} T={T} table={r.table} />}
            <span className="tabular-nums">#{r.num}</span>
            <span style={{ color: C.faint }}>·</span>
            <span className="tabular-nums">{T.dueAt(r.due)}</span>
          </div>
          <div className="text-[16px] font-medium leading-[1.4]" style={{ color: C.sub }}>
            {r.items.map((it, k) => (
              <span key={k}>{k > 0 && ' · '}<span className="whitespace-nowrap"><b className="font-semibold" style={{ color: C.ink }}>{it.qty}</b> {it.name}</span></span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
  if (bottom) {
    return (
      <aside className="flex-none flex flex-col min-h-0 max-h-[30%]" style={z}>
        <SectionLabel className="px-1.5 pb-2.5">{T.upcoming} <span style={{ color: C.ink }}>{rows.length}</span></SectionLabel>
        {list}
      </aside>
    );
  }
  return (
    <aside className="flex-none w-[320px] max-[1100px]:w-[290px] flex flex-col min-h-0 pb-2" style={z}>
      <header className="flex items-baseline gap-2.5 px-1 pb-3">
        <h3 className="text-[24px] font-bold tracking-[-0.02em]" style={{ color: C.ink }}>{T.upcoming}</h3>
        <span className="text-[24px] font-medium tabular-nums" style={{ color: C.sub }}>{rows.length}</span>
      </header>
      {list}
      <p className="px-1.5 pt-3 text-[16px] font-medium leading-[1.4]" style={{ color: C.sub }}>{T.upcomingFoot}</p>
    </aside>
  );
}

export function EmptyKitchen({ T, next }: { T: KdsText; next: { name: string; at: string } | null }) {
  const row = (icon: ReactNode, bold: string, rest: string) => (
    <div className="min-h-[60px] px-[18px] py-3 flex items-center gap-3.5 text-[17px] font-medium leading-[1.35]" style={{ background: C.surface, color: C.ink }}>
      <span className="flex-none" style={{ color: C.sub }}>{icon}</span>
      <span><b className="font-semibold">{bold}</b> {rest}</span>
    </div>
  );
  return (
    <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center text-center gap-2.5 p-6">
      <CircleCheck className="w-11 h-11" strokeWidth={2} aria-hidden style={{ color: C.ink }} />
      <p className="text-[26px] font-bold tracking-[-0.02em]" style={{ color: C.ink }}>{T.emptyTitle}</p>
      <p className="text-[17px] font-medium max-w-[520px] leading-[1.45]" style={{ color: C.sub }}>
        {T.emptyBody}
        {next && <> {T.emptyNext} <b className="font-semibold" style={{ color: C.ink }}>{T.emptyNextAt(next.name, next.at)}</b>.</>}
      </p>
      <div className="mt-[18px] w-full max-w-[560px] text-left rounded-[22px] overflow-hidden flex flex-col gap-px" style={{ background: C.line }}>
        {row(<Check className="w-[22px] h-[22px]" strokeWidth={2.2} />, T.tipTap, T.tipTapRest)}
        {row(<Hand className="w-[22px] h-[22px]" strokeWidth={2.2} />, T.tipHold, T.tipHoldRest)}
        {row(<RotateCcw className="w-[22px] h-[22px]" strokeWidth={2.2} />, T.tipRecall, T.tipRecallRest)}
      </div>
    </div>
  );
}

/** "N tickets más →" en el borde derecho del pie (o "← Volver al principio"). */
export function MoreButton({ T, hidden, fresh, late, canBack, gap, onNext, onBack }: {
  T: KdsText; hidden: number; fresh: number; late: number; canBack: boolean; onNext: () => void; onBack: () => void;
  /** Hueco visible en el riel con tickets en la página siguiente: el pie se hace evidente (sin avanzar solo). */
  gap?: boolean;
}) {
  if (!hidden && !canBack) return null;
  if (!hidden) {
    return (
      <button type="button" onClick={onBack} className="flex-none h-[52px] pl-4 pr-5 rounded-full inline-flex items-center gap-2.5 text-[18px] font-bold whitespace-nowrap active:scale-[.98]"
        style={{ background: C.fill, color: C.ink }}>
        <ArrowLeft className="w-6 h-6" strokeWidth={2.4} aria-hidden /> {T.backToStart}
      </button>
    );
  }
  const label = gap ? T.moreTicketsSee(hidden) : T.moreTickets(hidden);
  return (
    <button type="button" onClick={onNext} aria-label={label}
      className={`flex-none rounded-full inline-flex items-center gap-2.5 font-bold whitespace-nowrap active:scale-[.98] tabular-nums ${gap ? 'h-[56px] pl-6 pr-4 text-[20px]' : 'h-[52px] pl-5 pr-3 text-[18px]'}`}
      style={gap ? { background: C.inverse, color: C.onInverse } : { background: C.fill, color: C.ink }}>
      <span>{label}</span>
      {fresh > 0 && <span className="h-[30px] px-2.5 rounded-full inline-flex items-center text-[16px] font-semibold" style={{ background: C.accent, color: C.onAccent }}>{T.moreNew(fresh)}</span>}
      {late > 0 && <span className="h-[30px] px-2.5 rounded-full inline-flex items-center text-[16px] font-bold" style={{ background: C.critical, color: C.onCritical }}>{T.moreLate(late)}</span>}
      <ArrowRight className="w-6 h-6" strokeWidth={2.4} aria-hidden />
    </button>
  );
}

/** Aviso con Deshacer y cuenta regresiva (CounterToast), centrado en el pie: no tapa ningún Listo. */
export function KdsToast({ text, tone, ms, undoLabel, onUndo }: { text: string; tone: 'ok' | 'error'; ms: number; undoLabel?: string; onUndo?: () => void }) {
  const [go, setGo] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setGo(true)); return () => cancelAnimationFrame(id); }, []);
  const err = tone === 'error';
  return (
    <div role="status" aria-live="polite"
      className="absolute z-60 left-1/2 -translate-x-1/2 max-w-[min(520px,calc(100%-32px))] rounded-[18px] pl-5 pr-1.5 pt-[3px] pb-[9px] min-h-[54px] flex items-center gap-4 overflow-hidden shadow-2xl"
      style={{ bottom: 'max(4px, env(safe-area-inset-bottom))', background: err ? C.critical : C.inverse, color: err ? C.onCritical : C.onInverse }}>
      <span className="text-[16px] font-semibold py-2 min-w-0">{text}</span>
      {undoLabel && onUndo && (
        <button type="button" onClick={onUndo} className="flex-none h-[42px] px-4 rounded-[14px] font-semibold text-[16px] inline-flex items-center gap-2"
          style={{ background: 'color-mix(in srgb, currentColor 16%, transparent)' }}>
          <RotateCcw className="w-[18px] h-[18px]" strokeWidth={2.2} aria-hidden /> {undoLabel}
        </button>
      )}
      {undoLabel && (
        <>
          <span className="absolute left-5 right-5 bottom-[3px] h-[3px] rounded-sm opacity-[.22]" style={{ background: 'currentColor' }} />
          <span className="absolute left-5 bottom-[3px] h-[3px] rounded-sm opacity-95"
            style={{ background: 'currentColor', width: go ? 0 : 'calc(100% - 40px)', transition: `width ${ms}ms linear` }} />
        </>
      )}
    </div>
  );
}
