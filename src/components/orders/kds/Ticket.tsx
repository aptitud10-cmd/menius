'use client';

// Ticket de cocina, segunda pasada (2026-12-09): legible a 2 m y a la altura de Toast /
// Fresh KDS, con la identidad del Counter (tokens, tipo de pedido, alergia roja).
// - Todo en `em` sobre `--t` (escala que pone el riel): en un monitor grande o con pocos
//   tickets el ticket entero crece, no solo el ancho.
// - Cabecera con el estado: neutra a tiempo, ámbar por vencer, roja atrasado (y el borde
//   del ticket del mismo color). El reloj grande a la derecha del nombre.
// - Jerarquía: plato 24/700, opciones 18/500, quitas "NO …" 18/700 en rojo, cantidad > 1
//   como "2×" en negro.
// - Una sola columna de lectura; mantener apretado no mueve el texto.
import { memo, useRef, useState, type CSSProperties } from 'react';
import { Ban, Bike, Check, ChevronDown, Clock, OctagonAlert, ShoppingBag, TriangleAlert, UtensilsCrossed } from 'lucide-react';
import type { Order } from '@/types';
import type { KitchenItem } from '@/lib/kitchen';
import { isAllergyText, stripNoteLabel } from '../counter/ui';
import { parseUnavailable } from '@/lib/orders/item-unavailable';
import { C, K } from './ui';
import { isPlateItem, shoutNo, type TicketTime } from './model';
import type { KdsText } from './text';

export interface TicketView {
  order: Order;
  items: KitchenItem[];
  counter: { qty: number; name: string }[];
  allergies: string[];
  time: TicketTime;
  /** Hora pactada de un programado (ms) o null. */
  scheduledAt: number | null;
  /** "Maria G." o, en una mesa sin nombre, "Mesa 4". */
  title: string;
  /** El título ya dice la mesa: no repetir el tipo. */
  showKind: boolean;
  table: string | null;
  num: string;
  /** Otras estaciones del pedido (solo con filtro de estación). */
  others: { name: string; done: boolean }[];
  orderNote: string | null;
}

interface TicketProps {
  v: TicketView;
  T: KdsText;
  /** Nombre de la estación de esta pantalla (null = toda la cocina). */
  stationName: string | null;
  selected?: boolean;
  fresh?: boolean;
  tint?: boolean;
  /** Claves (KitchenItem.key) de los platos tachados. */
  struck: readonly string[];
  holdIndex?: number | null;
  /** El Listo queda pegado abajo (celular acostado, o un ticket más alto que la pantalla). */
  stickyReady?: boolean;
  /** Queda parte del ticket por ver abajo: "Sigue abajo" sobre el Listo. */
  moreBelow?: boolean;
  /** Ticket más alto que la pantalla: reserva sobre el Listo la fila de "Sigue abajo" (nunca tapa contenido). */
  reservePad?: boolean;
  timeFmt: (ms: number) => string;
  onTap?: (it: KitchenItem) => void;
  onLong?: (it: KitchenItem) => void;
  onBump?: () => void;
}

const HOLD_MS = 650;
/** Base de 16 px por la escala del riel. */
const ROOT: CSSProperties = { fontSize: 'calc(var(--t, 1) * 16px)' };

/** Reloj de la cabecera: "22" + "min"; pasada la hora, "1 h 05". */
function Clock2({ min }: { min: number }) {
  if (min < 60) {
    return <>{min}<span className="text-[.55em] font-semibold ml-[.15em]">min</span></>;
  }
  return <>{Math.floor(min / 60)}<span className="text-[.55em] font-semibold mx-[.15em]">h</span>{String(min % 60).padStart(2, '0')}</>;
}

/** Tipo de pedido con ícono (KindTag del Counter) en em y con color propio. */
function Kind({ order, T, table, color }: { order: Order; T: KdsText; table: string | null; color?: string }) {
  const t = order.order_type ?? 'dine_in';
  const Icon = t === 'delivery' ? Bike : t === 'pickup' ? ShoppingBag : UtensilsCrossed;
  const c = color ?? (t === 'delivery' ? C.blue : t === 'pickup' ? C.violet : C.ink);
  const label = t === 'delivery' ? T.delivery : t === 'pickup' ? T.pickup : table ? `${T.dineIn} ${table}` : T.dineIn;
  return (
    <span className="inline-flex items-center gap-[.375em] font-semibold whitespace-nowrap" style={{ color: c }}>
      <Icon className="w-[1.125em] h-[1.125em] flex-none" strokeWidth={2.4} aria-hidden />
      {label}
    </span>
  );
}

export const Ticket = memo(function Ticket({
  v, T, stationName, selected, fresh, tint, struck, holdIndex, stickyReady, moreBelow, reservePad, timeFmt, onTap, onLong, onBump,
}: TicketProps) {
  const { time } = v;
  const late = time.state === 'late';
  const warn = time.state === 'warn';
  const done = new Set(struck);
  // Lo que el Counter quitó porque no había ("No hay"): el plato ya no está en la
  // lista; esto avisa a quien lo tenía empezado o lo vio en el ticket impreso.
  const removed = parseUnavailable(v.order.unavailable_items);
  // Cabecera y borde con el color de urgencia (tokens del Counter).
  const headBg = late ? C.critical : warn ? C.warnBg : tint ? `color-mix(in srgb, ${C.accent} 22%, ${C.fill})` : C.fill;
  const headInk = late ? C.onCritical : C.ink;
  const timerInk = late ? C.onCritical : warn ? C.warnText : C.ink;
  const edge = late ? C.critical : warn ? C.warnBar : null;
  const StatusIcon = late ? TriangleAlert : Clock;
  const status = late ? T.lateBy(minutesShort(time.lateMin))
    : v.scheduledAt && !warn ? T.forTime(timeFmt(v.scheduledAt))
      : T.readyIn(time.leftMin);
  // Columna angosta: el estado abreviado entra en la misma fila que el tipo y el número.
  const statusShort = late ? T.lateByShort(minutesShort(time.lateMin))
    : v.scheduledAt && !warn ? timeFmt(v.scheduledAt)
      : T.readyInShort(time.leftMin);
  return (
    <article
      data-ticket={v.order.id}
      className="@container relative rounded-[1.375em] overflow-clip flex flex-col"
      style={{
        ...ROOT,
        background: C.surface,
        outline: edge ? `${late ? 3 : 2}px solid ${edge}` : undefined,
        outlineOffset: edge ? -(late ? 3 : 2) : undefined,
        boxShadow: selected ? `0 0 0 4px ${K.focusRing}` : undefined,
      }}
    >
      {/* Nuevo: franja arriba, no una píldora en la fila del tipo (en columnas angostas se caía sola a otra línea). */}
      {fresh && (
        <div className="h-[1.75em] flex-none flex items-center justify-center text-[.875em] font-extrabold uppercase tracking-[.08em]" style={{ background: C.accent, color: C.onAccent }}>{T.fresh}</div>
      )}
      {/* Cabecera de 2 filas: nombre + reloj; tipo + número + estado. */}
      <header className="pt-[.6875em] pb-[.625em] pl-[1em] pr-[.875em] flex flex-col gap-[.25em] [@media(max-height:500px)]:pt-[.5em] [@media(max-height:500px)]:pb-[.4375em] [@media(max-height:500px)]:gap-[.125em]"
        style={{ background: headBg, color: headInk, transition: 'background-color .6s' }}>
        <div className="flex items-baseline justify-between gap-[.5em]">
          <span className="min-w-0 truncate text-[1.375em] font-bold leading-[1.2] tracking-[-0.015em] [@media(max-height:500px)]:text-[1.25em]">{v.title}</span>
          <span className="flex-none text-[1.75em] font-extrabold leading-none tracking-[-0.02em] tabular-nums [@media(max-height:500px)]:text-[1.5em]" style={{ color: timerInk }}
            aria-label={T.minutes(time.elapsedMin)}>
            <Clock2 min={time.elapsedMin} />
          </span>
        </div>
        <div className="flex items-center flex-wrap gap-x-[.5em] gap-y-[.125em] text-[1.0625em] leading-[1.3]">
          {v.showKind && <Kind order={v.order} T={T} table={v.table} color={late ? C.onCritical : undefined} />}
          <span className="font-semibold tabular-nums" style={{ color: late ? C.onCritical : C.ink }}>#{v.num}</span>
          <span className="ml-auto inline-flex items-center gap-[.3em] whitespace-nowrap tabular-nums"
            style={{ color: late ? C.onCritical : warn ? C.warnText : C.ink, fontWeight: late || warn ? 800 : 700 }}>
            <StatusIcon className="w-[1em] h-[1em] flex-none @max-[20em]:hidden" strokeWidth={2.6} aria-hidden />
            <span className="@max-[20em]:sr-only">{status}</span>
            <span className="@min-[20em]:hidden" aria-hidden>{statusShort}</span>
          </span>
        </div>
      </header>

      <div className="pt-[.75em] pb-[1em] pl-[1em] pr-[.875em] flex flex-col gap-[.625em]">
        {v.allergies.length > 0 && (
          <p className="flex items-start gap-[.5em] rounded-[.875em] px-[.75em] py-[.625em] text-[1.125em] font-bold leading-[1.3]" style={{ background: C.critical, color: C.onCritical }}>
            <OctagonAlert className="w-[1.1em] h-[1.1em] flex-none mt-[.05em]" strokeWidth={2.6} aria-hidden />
            <span>{T.allergy}: {v.allergies.join(' · ')}</span>
          </p>
        )}
        {removed.length > 0 && (
          <div className="rounded-[.875em] px-[.75em] py-[.5em] flex flex-col gap-[.125em]" style={{ background: C.fill }}>
            <p className="flex items-center gap-[.375em] text-[1em] font-extrabold uppercase tracking-[.04em] leading-[1.3]" style={{ color: C.red }}>
              <Ban className="w-[1.1em] h-[1.1em] flex-none" strokeWidth={2.6} aria-hidden /> {T.soldOut}
            </p>
            {removed.map((e, k) => (
              <p key={k} className="text-[1.25em] font-bold leading-[1.25] line-through decoration-2 [overflow-wrap:anywhere]" style={{ color: C.sub }}>
                {e.qty > 1 ? `${e.qty}× ` : ''}{e.variant ? `${e.name} · ${e.variant}` : e.name}
              </p>
            ))}
          </div>
        )}
        {v.orderNote && (
          <p className="text-[1.125em] font-semibold leading-[1.3]" style={{ color: C.ink }}>
            <span className="font-medium" style={{ color: C.sub }}>{T.orderNote}:</span> {v.orderNote}
          </p>
        )}
        <div className="flex flex-col">
          {v.items.map((it, k) => (
            <ItemRow key={it.key} it={it} T={T} first={k === 0} struck={done.has(it.key)}
              hold={holdIndex === it.index} onTap={onTap} onLong={onLong} />
          ))}
        </div>
        {!stationName && v.counter.length > 0 && (
          // Lo que sale del mostrador (bebidas, postres): una línea compacta, "Coke ×2 · Cheesecake".
          <p className="text-[1.125em] font-semibold leading-[1.3]" style={{ color: C.sub }}>
            {T.atCounter}:{' '}
            <b className="font-bold" style={{ color: C.ink }}>{v.counter.map((c) => (c.qty > 1 ? `${c.name} ×${c.qty}` : c.name)).join(' · ')}</b>
          </p>
        )}
        {stationName && v.others.length > 0 && (
          <p className="text-[1.125em] font-medium leading-[1.35]" style={{ color: C.sub }}>
            {T.alsoIn}{' '}
            {v.others.map((o, k) => (
              <span key={o.name}>{k > 0 && ' · '}<b className="font-bold" style={{ color: C.ink }}>{o.name}</b>{o.done ? ` ${T.stationDone}` : ''}</span>
            ))}
          </p>
        )}
        <div className={stickyReady ? 'sticky bottom-0 -mx-[.25em] px-[.25em] pb-[.25em] pt-[.5em]' : ''} style={stickyReady ? { background: C.surface } : undefined}>
          {/* Lo que pasa por debajo del Listo fijo se desvanece en vez de asomar cortado. */}
          {stickyReady && (
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-full h-[.75em]"
              style={{ background: `linear-gradient(to bottom, transparent, ${C.surface})` }} />
          )}
          {/* Ticket más alto que la pantalla: fila propia (fondo sólido) para "Sigue abajo", así la
              píldora nunca tapa contenido; solo aparece si queda contenido real por ver. */}
          {reservePad && (
            <div className="h-[2.5em] flex items-start justify-center">
              {moreBelow && (
                <span className="inline-flex items-center gap-[.25em] h-[1.875em] px-[.75em] rounded-full text-[1em] font-bold" style={{ background: C.fill, color: C.ink }}>
                  <ChevronDown className="w-[1.1em] h-[1.1em]" strokeWidth={2.6} aria-hidden /> {T.moreBelow}
                </span>
              )}
            </div>
          )}
          <button type="button" onClick={onBump}
            className="w-full h-[4em] rounded-[.875em] active:scale-[.98] transition-transform touch-manipulation [@media(max-height:500px)]:h-[3em]"
            style={{ background: C.inverse, color: C.onInverse }}>
            <span className="text-[1.375em] font-bold [@media(max-height:500px)]:text-[1.25em]">{stationName ? T.readyAt(stationName) : T.ready}</span>
          </button>
        </div>
      </div>
    </article>
  );
});

/** "4 min" · "1 h 5 min" para el estado (sin depender de model para no romper el memo). */
function minutesShort(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Tocar = tachar (ya salió). Mantener apretado 650 ms = se acabó (86). */
function ItemRow({ it, T, first, struck, hold, onTap, onLong }: {
  it: KitchenItem; T: KdsText; first: boolean; struck: boolean; hold: boolean;
  onTap?: (it: KitchenItem) => void; onLong?: (it: KitchenItem) => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longFired = useRef(false);
  const [pressing, setPressing] = useState(false);
  const canHold = !!it.productId && !isPlateItem(it);
  const start = () => {
    longFired.current = false;
    if (!canHold) return;
    setPressing(true);
    timer.current = setTimeout(() => { longFired.current = true; setPressing(false); onLong?.(it); }, HOLD_MS);
  };
  const cancel = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setPressing(false); };
  const note = it.note ? stripNoteLabel(it.note) : null;
  const noteIsAllergy = isAllergyText(it.note);
  const held = hold || pressing;
  const plate = isPlateItem(it);
  const strike: CSSProperties | undefined = struck ? { textDecoration: 'line-through', textDecorationThickness: 2, opacity: 0.4 } : undefined;
  const many = it.qty > 1 && !struck;
  return (
    <div role="button" tabIndex={-1} aria-pressed={struck} data-item={it.index}
      onPointerDown={start} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (!longFired.current) onTap?.(it); }}
      className={`grid grid-cols-[2em_1fr] gap-x-[.5em] cursor-pointer touch-manipulation select-none ${first ? 'pt-[.125em] pb-[.625em]' : 'py-[.625em]'}`}
      style={{
        borderTop: first ? undefined : `1px solid ${held ? 'transparent' : C.line}`,
        // El resaltado va por fuera (sombra), así el texto no se mueve al apretar.
        ...(held ? { background: C.fill, borderRadius: '.625em', boxShadow: `0 0 0 .4em ${C.fill}` } : null),
        transition: 'background-color .15s',
      }}>
      <span className="w-[2em] h-[2em] rounded-[.5em] inline-flex items-center justify-center font-extrabold tabular-nums leading-none"
        // "2×" relleno (lo más visible); "1" con borde: se lee sin competir con "2×".
        style={many ? { background: C.inverse, color: C.onInverse, fontSize: '1.0625em' }
          : struck ? { background: C.fill, color: C.sub, fontSize: '1.0625em' }
            : { boxShadow: `inset 0 0 0 2px ${C.sub}`, color: C.ink, fontSize: '1.0625em' }}>
        {struck ? <Check className="w-[1.2em] h-[1.2em]" strokeWidth={3} aria-hidden /> : many ? `${it.qty}×` : it.qty}
      </span>
      <div className="text-[1.5em] font-bold leading-[1.18] tracking-[-0.015em] pt-[.06em] [overflow-wrap:anywhere]" style={{ color: C.ink, ...strike }}>{it.name}</div>
      {(it.lines.length > 0 || note || plate) && (
        <div className="col-start-2 mt-[.3em] flex flex-col gap-[.15em]" style={strike}>
          {plate && <div className="text-[1.125em] font-semibold leading-[1.3]" style={{ color: C.sub }}>{T.ownPlate}</div>}
          {it.lines.map((l, k) => (
            <div key={k} className={`text-[1.125em] leading-[1.3] ${l.indent ? 'relative pl-[1.25em]' : ''}`}
              style={{ color: l.kind === 'no' ? C.red : C.ink, fontWeight: l.kind === 'no' ? 800 : 500 }}>
              {l.indent && <span className="absolute left-0" style={{ color: C.sub }} aria-hidden>↳</span>}
              {l.kind === 'no' ? shoutNo(l.text) : l.text}
            </div>
          ))}
          {note && (noteIsAllergy ? (
            <div className="text-[1.125em] font-extrabold leading-[1.3]" style={{ color: C.red }}>{T.allergy}: {note}</div>
          ) : (
            <div className="text-[1.125em] font-semibold leading-[1.3]" style={{ color: C.ink }}>
              <span className="font-medium" style={{ color: C.sub }}>{T.note}:</span> {note}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Pedido cancelado mientras estaba en pantalla: 2 min adelante, platos tachados, "Entendido". */
export function CancelledTicket({ order, items, title, showKind, table, num, T, elapsedMin, onDismiss }: {
  order: Order; items: KitchenItem[]; title: string; showKind: boolean; table: string | null; num: string; T: KdsText;
  elapsedMin: number; onDismiss?: () => void;
}) {
  return (
    <article data-ticket={`x-${order.id}`} className="relative rounded-[1.375em] overflow-clip flex flex-col"
      style={{ ...ROOT, background: C.surface, outline: `3px solid ${C.critical}`, outlineOffset: -3 }}>
      <header className="pt-[.6875em] pb-[.625em] pl-[1em] pr-[.875em] flex flex-col gap-[.25em]" style={{ background: C.fill, color: C.ink }}>
        <div className="flex items-baseline justify-between gap-[.5em]">
          <span className="min-w-0 truncate text-[1.375em] font-bold leading-[1.2] tracking-[-0.015em]">{title}</span>
          <span className="flex-none text-[1.75em] font-extrabold leading-none tabular-nums" style={{ color: `color-mix(in srgb, ${C.sub} 45%, ${C.ink})` }}><Clock2 min={elapsedMin} /></span>
        </div>
        <div className="flex items-center flex-wrap gap-x-[.5em] gap-y-[.125em] text-[1.0625em] leading-[1.3]">
          {showKind && <Kind order={order} T={T} table={table} />}
          <span className="font-semibold tabular-nums" style={{ color: C.ink }}>#{num}</span>
          <span className="ml-auto inline-flex items-center gap-[.3em] h-[1.625em] px-[.5em] rounded-full font-extrabold whitespace-nowrap"
            style={{ background: C.critical, color: C.onCritical }}>
            <Ban className="w-[1em] h-[1em] flex-none" strokeWidth={2.6} aria-hidden /> {T.cancelled}
          </span>
        </div>
      </header>
      <div className="pt-[.75em] pb-[1em] pl-[1em] pr-[.875em] flex flex-col gap-[.625em]">
        <div className="flex flex-col">
          {items.map((it, k) => (
            <div key={it.index} className={`grid grid-cols-[2em_1fr] gap-x-[.5em] ${k === 0 ? 'pt-[.125em] pb-[.625em]' : 'py-[.625em]'}`}
              style={{ borderTop: k ? `1px solid ${C.line}` : undefined }}>
              <span className="w-[2em] h-[2em] rounded-[.5em] inline-flex items-center justify-center font-extrabold tabular-nums" style={{ background: C.fill, color: C.sub, fontSize: '1.0625em' }}>{it.qty}</span>
              <div className="text-[1.5em] font-bold leading-[1.18] pt-[.06em] line-through decoration-2" style={{ color: C.sub }}>{it.name}</div>
              {it.lines.length > 0 && (
                <div className="col-start-2 mt-[.3em] flex flex-col gap-[.15em]">
                  {it.lines.map((l, j) => <div key={j} className="text-[1.125em] font-medium leading-[1.3] line-through decoration-2" style={{ color: C.sub }}>{l.text}</div>)}
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="text-[1.125em] font-bold leading-[1.35]" style={{ color: C.ink }}>{T.cancelMsg}</p>
        <button type="button" onClick={onDismiss}
          className="w-full h-[4em] rounded-[.875em] active:scale-[.98]" style={{ background: C.fill, color: C.destructive }}>
          <span className="text-[1.375em] font-bold">{T.gotIt}</span>
        </button>
      </div>
    </article>
  );
}
