'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AlertOctagon, AlertTriangle, Ban, Banknote, CheckCircle2, Clock, ExternalLink, Minus, Navigation, Plus, ShoppingBag, Undo2 } from 'lucide-react';
import type { Order } from '@/types';
import { cn } from '@/lib/utils';
import { KindTag, NewCustomerTag, ReturningTag } from './KindTag';
import { DriverMiniMap, driverPosition, type Coords } from './DriverMap';
import { customerFlagLabel, type CustomerFlag } from '@/lib/customer-incidents';
import { shortOrderNumber } from '@/lib/orders/short-number';
import {
  C, RAISED, type CounterText, shortName, minsSince, minsLeft, itemCount, arrivedAt,
  orderAllergies, money, stripNoteLabel, scheduledWhen, waitingSince,
  PICKUP_WAIT_WARN_MINS, parseItems, isAllergyText, payState, payLabel,
} from './ui';

export type PrimaryKind = 'accept' | 'ready' | 'serve' | 'dispatch' | 'deliver' | 'complete';

/** La única acción principal de cada estado. Siempre la misma etiqueta y lugar. */
export function primaryAction(order: Order, T: CounterText, acceptMins: number): { kind: PrimaryKind; label: string } | null {
  const dineIn = order.order_type === 'dine_in';
  switch (order.status) {
    case 'pending':
      return { kind: 'accept', label: T.acceptMin(acceptMins) };
    case 'confirmed':
    case 'preparing':
    case 'almost_ready':
      return dineIn ? { kind: 'serve', label: T.serve } : { kind: 'ready', label: T.ready };
    case 'ready':
      if (dineIn) return { kind: 'serve', label: T.serve };
      // Delivery: "Salió" → el cliente recibe "va en camino" aunque el
      // repartidor no use su página (si la usa, su "Recogí" hace lo mismo).
      if (order.order_type === 'delivery') return { kind: 'dispatch', label: T.dispatched };
      return { kind: 'deliver', label: T.pickedUp };
    case 'out_for_delivery':
      return { kind: 'deliver', label: T.delivered };
    case 'served':
      return { kind: 'complete', label: T.closeTable };
    default:
      return null;
  }
}

export type TimeLevel = 'plain' | 'warn' | 'late';

/**
 * Tiempo de un pedido y qué tan urgente es (maqueta aprobada 2026-11-21,
 * .specify/docs/counter-auditoria/atrasos-prop.png). Los límites son los de siempre;
 * lo nuevo es cómo se muestra: en ámbar o rojo pasa a ser una ficha que se lee a 1 m.
 * ink = hora pactada de un programado (texto negro, sin alarma).
 */
export function orderTime(order: Order, T: CounterText): { text: string; level: TimeLevel; ink?: boolean } {
  // Terminado (Historial): nada espera. Antes caía al final ("esperando N min") y un pickup
  // entregado pasaba a rojo a los 60 min — y el chequeo de atrasos hacía sonar la alarma.
  if ((['delivered', 'completed', 'cancelled'] as string[]).includes(order.status)) {
    const at = new Date((order.updated_at as string | undefined) ?? order.created_at);
    return { text: at.toLocaleTimeString(T.locale, { hour: 'numeric', minute: '2-digit' }), level: 'plain' };
  }
  if (order.status === 'pending' && order.scheduled_for) {
    // Programado: lo que importa es la hora pactada, no cuándo se hizo el pedido.
    return { text: T.scheduledFor(scheduledWhen(order.scheduled_for, T.locale)), level: 'plain', ink: true };
  }
  if (order.status === 'pending') {
    const m = Math.max(0, Math.floor((Date.now() - waitingSince(order as Order & { updated_at?: string | null })) / 60_000));
    return { text: T.minAgo(m), level: m >= 5 ? 'warn' : 'plain' };
  }
  const pickedUpEarly = (order as Order & { driver_picked_up_at?: string | null }).driver_picked_up_at;
  if (pickedUpEarly && !['delivered', 'completed', 'cancelled'].includes(order.status)) {
    return { text: T.minAgo(minsSince(pickedUpEarly)), level: 'plain' };
  }
  if (['confirmed', 'preparing', 'almost_ready'].includes(order.status)) {
    const left = minsLeft(order);
    if (left == null) return { text: T.minAgo(minsSince(arrivedAt(order))), level: 'plain' };
    if (left < 0) return { text: T.late(-left), level: 'late' };
    return { text: T.readyIn(left), level: left <= 3 ? 'warn' : 'plain' };
  }
  // En camino: no "espera" en el local — cuánto hace que salió, sin alarma.
  const pickedUp = (order as Order & { driver_picked_up_at?: string | null }).driver_picked_up_at;
  if (order.status === 'out_for_delivery' || pickedUp) {
    return { text: T.minAgo(minsSince(pickedUp ?? (order.updated_at as string | undefined) ?? order.created_at)), level: 'plain' };
  }
  const since = minsSince((order.updated_at as string | undefined) ?? order.created_at);
  // Pickup: ámbar a los 15, nunca rojo (a los 30 el cron lo da por retirado). El
  // resto (delivery esperando repartidor) avisa a los 10.
  const level: TimeLevel = order.order_type === 'pickup'
    ? (since >= PICKUP_WAIT_WARN_MINS ? 'warn' : 'plain')
    : (since >= 10 ? 'warn' : 'plain');
  return { text: T.waiting(since), level };
}

/** A tiempo: texto gris al lado del nombre, como siempre. */
function TimeText({ info }: { info: ReturnType<typeof orderTime> }) {
  return (
    <span className="tabular-nums font-semibold text-[16px] whitespace-nowrap" style={{ color: info.ink ? C.ink : C.sub }}>
      {info.text}
    </span>
  );
}

/** Por vencer (ámbar con borde) o atrasado (rojo relleno): ficha en su propia fila. */
function TimeChip({ info }: { info: ReturnType<typeof orderTime> }) {
  const late = info.level === 'late';
  const Icon = late ? AlertTriangle : Clock;
  return (
    // max-w-full y baja de línea: en la columna Listos angosta (~960 px) se montaba sobre el
    // botón, y cortado con "…" escondía los minutos.
    <span className="self-start max-w-full inline-flex items-center gap-1.5 min-h-9 py-1 px-3 rounded-[18px] tabular-nums text-[18px] leading-tight font-bold"
      style={late
        ? { background: C.critical, color: C.onCritical }
        : { background: C.warnBg, color: C.warnText, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${C.warnText} 35%, transparent)` }}>
      <Icon className="w-[18px] h-[18px] flex-none" strokeWidth={2.4} aria-hidden />
      {/* La última palabra pegada a la anterior: baja "88 min" junto, nunca "min" solo. */}
      <span className="min-w-0">{(info.text.charAt(0).toUpperCase() + info.text.slice(1)).replace(/ (\S+)$/, '\u00a0$1')}</span>
    </span>
  );
}

/** Barra roja de 6 px a la izquierda de un pedido atrasado. critical (no red): en Oscuro red es rosado y el blanco no se lee. */
const LATE_BAR = `inset 6px 0 0 ${C.critical}`;

/** Pickup en Listo desde hace ≥30 min y sin pago online (eso va por reembolso). */
export function canMarkNoShow(order: Order): boolean {
  if (order.order_type !== 'pickup' || order.status !== 'ready') return false;
  if ((order as { payment_status?: string }).payment_status === 'paid') return false;
  return minsSince((order.updated_at as string | undefined) ?? order.created_at) >= PICKUP_WAIT_WARN_MINS;
}

/**
 * Delivery con repartidor: si todavía lo esperan o si ya va en camino. Sin esto
 * "Listo" y "En camino" se veían iguales y un toque cerraba el pedido con el
 * repartidor todavía en ruta.
 */
function driverInfo(order: Order, T: CounterText, routeStop?: { stop: number; of: number }): { text: string; moving: boolean; issue: boolean } | null {
  if (order.order_type !== 'delivery') return null;
  if (['delivered', 'completed', 'cancelled'].includes(order.status)) return null;
  const o = order as Order & {
    driver_picked_up_at?: string | null; driver_at_door_at?: string | null; driver_issue?: string | null;
    driver_failure_detail?: string | null;
    driver_id?: string | null; driver_offered_at?: string | null; driver_accepted_at?: string | null; driver_declined_name?: string | null;
  };
  // Dijo "No puedo" en la app: el pedido quedó sin repartidor, en rojo hasta que asignen otro.
  if (!order.driver_name && o.driver_declined_name && !o.driver_picked_up_at && !o.driver_at_door_at) {
    return { text: T.driverDeclined(shortName(o.driver_declined_name, o.driver_declined_name)), moving: false, issue: true };
  }
  // Repartidor que escaneó el QR sin que lo asignaran en la tablet: no tiene
  // nombre, pero sus marcas (recogí / en la puerta) sí — antes no se veía.
  if (!order.driver_name && !o.driver_picked_up_at && !o.driver_at_door_at) return null;
  const name = order.driver_name ? shortName(order.driver_name, order.driver_name) : T.driver;
  const base = o.driver_at_door_at ? `${T.driverAtDoor} · ${name}`
    : o.driver_picked_up_at || order.status === 'out_for_delivery' ? `${T.driverOnWay} · ${name}`
    // Del equipo: le llegó "Te asignaron" y todavía no respondió / ya aceptó.
    // Sin aviso (sin app, versión vieja) queda en "esperando" como antes.
    : o.driver_id && o.driver_accepted_at ? T.driverAccepted(name)
    : o.driver_id && o.driver_offered_at ? T.driverOffered(name)
    : T.driverWaiting(name);
  // Problema marcado por el repartidor: manda sobre "en camino / en la puerta".
  const failWhy = o.driver_issue === 'failed' && o.driver_failure_detail ? T.failDetail(o.driver_failure_detail) : '';
  const issueText = o.driver_issue ? [T.driverIssue(o.driver_issue), failWhy].filter(Boolean).join(' · ') || undefined : undefined;
  const shown = issueText ? `${issueText} · ${name}` : base;
  const text = routeStop ? `${shown} · ${T.routeStop(routeStop.stop, routeStop.of)}` : shown;
  const moving = !!(o.driver_at_door_at || o.driver_picked_up_at || order.status === 'out_for_delivery');
  return { text, moving, issue: !!issueText };
}

function DriverLine({ order, T, routeStop }: { order: Order; T: CounterText; routeStop?: { stop: number; of: number } }) {
  const info = driverInfo(order, T, routeStop);
  if (!info) return null;
  const { text, moving, issue } = info;
  // Sin relleno: en camino / en la puerta en azul con ícono; esperando, en gris;
  // problema del repartidor, en rojo con alerta.
  return (
    <p className="flex items-center gap-2 text-[16px] font-semibold leading-snug" style={{ color: issue ? C.red : moving ? C.blue : C.sub }}>
      {issue ? <AlertTriangle className="w-4 h-4 flex-none" strokeWidth={2.4} aria-hidden />
        : moving && <Navigation className="w-4 h-4 flex-none" fill="currentColor" aria-hidden />}
      <span className="min-w-0">{text}</span>
    </p>
  );
}

/**
 * Cliente marcado (customer-incidents): un pedido anterior no lo recibió o no
 * lo pagó. El restaurante decide si llamar, aceptar o rechazar.
 */
export function CustomerFlagLine({ order, T, size = 'md' }: { order: Order; T: CounterText; size?: 'md' | 'lg' }) {
  const flag = (order as Order & { customer_flag?: CustomerFlag | null }).customer_flag;
  if (!flag || flag.incident_count <= 0 || order.status === 'cancelled') return null;
  const lg = size === 'lg';
  return (
    <p className={lg
      ? 'flex items-center gap-2.5 rounded-xl px-4 py-3 text-[18px] min-[880px]:text-[19px] font-semibold leading-snug'
      : 'flex items-center gap-2 rounded-xl px-3 py-2.5 text-[16px] font-semibold leading-snug'}
      style={{ background: C.warnBg, color: C.warnText, boxShadow: `inset ${lg ? 4 : 3}px 0 0 ${C.warnBar}` }}>
      <AlertTriangle className={lg ? 'w-[22px] h-[22px] flex-none' : 'w-[18px] h-[18px] flex-none'} strokeWidth={2.4} aria-hidden />
      <span className="min-w-0">{customerFlagLabel(flag, T.locale.startsWith('en'))}</span>
    </p>
  );
}

/**
 * Alergia: el ÚNICO bloque rojo sólido de la pantalla, igual en Claro y Oscuro.
 * Tiene que verse a dos metros.
 */
export function AllergyBlock({ T, text, size = 'md' }: { T: CounterText; text: string; size?: 'md' | 'lg' }) {
  const lg = size === 'lg';
  return (
    <p className={cn('flex items-start gap-2 rounded-xl font-semibold leading-snug', lg ? 'px-4 py-3 text-[19px]' : 'px-3 py-2.5 text-[17px]')}
      style={{ background: C.critical, color: C.onCritical }}>
      <AlertOctagon className={cn('flex-none mt-px', lg ? 'w-[22px] h-[22px]' : 'w-[19px] h-[19px]')} strokeWidth={2.4} aria-hidden />
      <span className="min-w-0"><b className="font-bold">{T.allergy}:</b> {stripNoteLabel(text)}</span>
    </p>
  );
}

/** Contexto del mapa del repartidor (coordenadas del local, tema oscuro, millas o km). */
export type BoardMap = { restaurant: Coords | null; dark: boolean; miles: boolean };

/**
 * Platos del pedido en la tarjeta, como la vista nueva de la tablet de Uber (2026-12-12):
 * hasta 3 con sus opciones y "+N más". La nota de un plato va en ámbar; una alergia no
 * va acá (tiene su bloque rojo).
 */
function CardItems({ order, T, max = 3 }: { order: Order; T: CounterText; max?: number }) {
  const items = (order.items ?? []).flatMap(parseItems);
  if (items.length === 0) return null;
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  return (
    <ul className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: C.line }}>
      {shown.map((it, i) => {
        const opts = [...it.lines.map((l) => l.text), ...it.extras.map((e) => `+ ${e.name}`)];
        const note = it.notes && !isAllergyText(it.notes) ? stripNoteLabel(it.notes) : null;
        return (
          <li key={i} className="grid grid-cols-[24px_1fr] gap-x-2.5">
            <span className="text-[18px] font-bold tabular-nums leading-snug" style={{ color: C.ink }}>{it.qty}</span>
            <div className="min-w-0">
              <p className="text-[18px] font-semibold leading-snug" style={{ color: C.ink }}>{it.name}{it.variant ? ` · ${it.variant}` : ''}</p>
              {(opts.length > 0 || note) && (
                <p className="text-[16px] font-medium leading-snug line-clamp-2" style={{ color: C.sub }}>
                  {opts.join(' · ')}
                  {note && <>{opts.length > 0 ? ' · ' : ''}<span style={{ color: C.warnText }}>{note}</span></>}
                </p>
              )}
            </div>
          </li>
        );
      })}
      {rest > 0 && <li className="pl-[34px] text-[16px] font-semibold" style={{ color: C.sub }}>{T.moreItems(rest)}</li>}
    </ul>
  );
}

/** Pedido en preparación con hora estimada: lleva el − / + del tiempo. */
function hasEtaStepper(order: Order): boolean {
  return ['confirmed', 'preparing', 'almost_ready'].includes(order.status) && minsLeft(order) != null;
}

/**
 * "Listo en 8 min" con − / + de a 5 min, como la tablet de Uber. Los toques seguidos se
 * juntan (1,2 s) y sale UN solo cambio: cada demora de 5 min o más le manda al cliente el
 * email "Nueva hora", y tres toques no pueden ser tres emails. Atrasado, el + cuenta desde
 * ahora (igual que los botones +5/+10 del pedido abierto).
 */
function EtaStepper({ order, T, busy, onAdjust }: {
  order: Order; T: CounterText; busy: boolean; onAdjust: (o: Order, totalMins: number) => void;
}) {
  const [pending, setPending] = useState(0);
  const pendingRef = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const left = minsLeft(order);
  if (left == null) return null;
  const est = Number(order.estimated_ready_minutes ?? 0);
  const late = left < 0;
  const base = late ? est - left : est;
  const shown = late ? (pending > 0 ? pending : left) : left + pending;
  const showLate = shown < 0;
  const bump = (d: number) => {
    const next = pendingRef.current + d;
    pendingRef.current = next;
    setPending(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const total = pendingRef.current;
      pendingRef.current = 0;
      timer.current = null;
      setPending(0);
      if (total !== 0) onAdjust(order, base + total);
    }, 1200);
  };
  const color = showLate ? C.red : shown <= 3 ? C.warnText : C.ink;
  const stepBtn = 'h-full grid place-items-center rounded-xl disabled:opacity-30 active:scale-95 transition-transform';
  return (
    <div className="flex-[3_1_210px] min-w-0 h-[52px] rounded-xl grid grid-cols-[52px_1fr_52px] items-center" style={{ background: C.fill }}
      onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" aria-label={T.lessTime} disabled={busy || shown <= 5} onClick={() => bump(-5)} className={stepBtn} style={{ color: C.ink }}>
        <Minus className="w-6 h-6" strokeWidth={2.6} />
      </button>
      <span className="text-center leading-none" role="status" aria-live="polite">
        <span className="block text-[13px] font-semibold" style={{ color: showLate ? C.red : C.sub }}>{showLate ? T.lateLabel : T.readyInLabel}</span>
        <span className="block mt-0.5 text-[20px] font-bold tabular-nums" style={{ color }}>{T.min(Math.abs(shown))}</span>
      </span>
      <button type="button" aria-label={T.moreTime} disabled={busy} onClick={() => bump(5)} className={stepBtn} style={{ color: C.ink }}>
        <Plus className="w-6 h-6" strokeWidth={2.6} />
      </button>
    </div>
  );
}

/**
 * Delivery en la calle con GPS: tarjeta con mini mapa, repartidor y minutos para
 * llegar (la tarjeta del repartidor de la tablet de Uber, pero yendo a entregar).
 */
function OnTheWayCard({ order, T, currency, busy, onOpen, onPrimary, map, routeStop }: {
  order: Order; T: CounterText; currency: string; busy: boolean;
  onOpen: () => void; onPrimary: (kind: PrimaryKind) => void; map: BoardMap;
  routeStop?: { stop: number; of: number };
}) {
  const action = primaryAction(order, T, 0);
  const info = driverInfo(order, T, routeStop);
  const pay = payState(order);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      className="relative shrink-0 rounded-[22px] px-5 pt-[18px] pb-5 flex flex-col gap-3 text-left cursor-pointer outline-hidden focus-visible:ring-4 focus-visible:ring-black/20"
      style={{ background: C.surface }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-bold text-[22px] leading-tight tracking-[-0.015em] truncate" style={{ color: C.ink }}>
          {shortName(order.customer_name, '—')}
        </span>
        {/* En la puerta ya lo dice la fila del repartidor. */}
        {!order.driver_at_door_at && (
          <span className="font-semibold text-[16px] whitespace-nowrap" style={{ color: C.sub }}>{T.driverOnWay}</span>
        )}
      </div>
      <div className="flex items-center gap-x-2 min-w-0 text-[16px] font-medium" style={{ color: C.sub }}>
        <KindTag order={order} T={T} />
        <span className="tabular-nums flex-none">#{shortOrderNumber(order.order_number)}</span>
        {order.delivery_address && (
          <span className="min-w-0 truncate"><span aria-hidden style={{ color: C.faint }}>·</span> {order.delivery_address}</span>
        )}
      </div>
      <DriverMiniMap order={order} T={T} restaurant={map.restaurant} dark={map.dark} miles={map.miles} routeStop={routeStop}
        aside={
          <span className="flex-none tabular-nums text-[16px] font-medium" style={{ color: C.sub }}>
            {pay.kind === 'cash' ? `${T.cash} ${money(Number(order.total), currency)}` : payLabel(order, T, currency)}
          </span>
        } />
      {info?.issue && <DriverLine order={order} T={T} />}
      {action && (
        <button
          type="button"
          disabled={busy}
          onClick={(e) => { e.stopPropagation(); onPrimary(action.kind); }}
          className="mt-0.5 h-[52px] rounded-xl font-semibold text-[18px] transition-transform active:scale-[.98] disabled:opacity-50"
          style={{ background: C.fill, color: C.ink }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

/**
 * Cómo se pagó, en vivo (cambia solo si llega un reembolso desde Stripe).
 * Cancelado manda: va en rojo y antes que el pago. Pedro 2026-12-16: "el
 * Counter debería mostrar todo: pagado en cash, pagado online, refund".
 */
export function PayChip({ order, T, currency }: { order: Order; T: CounterText; currency: string }) {
  const p = payState(order);
  const cancelled = order.status === 'cancelled';
  const icon = cancelled ? <Ban className="w-4 h-4 flex-none" strokeWidth={2.4} aria-hidden />
    : p.kind === 'refunded' || p.kind === 'partial' ? <Undo2 className="w-4 h-4 flex-none" strokeWidth={2.4} aria-hidden />
    : p.kind === 'cash' ? <Banknote className="w-4 h-4 flex-none" strokeWidth={2.2} aria-hidden />
    : <CheckCircle2 className="w-4 h-4 flex-none" strokeWidth={2.4} aria-hidden />;
  const text = cancelled
    // Cancelado pero todavía cobrado (el reembolso automático no salió o está pendiente): que se vea.
    ? [T.payCancelled, p.kind === 'refunded' || p.kind === 'partial' ? payLabel(order, T, currency) : p.kind === 'online' ? T.payStillCharged : null].filter(Boolean).join(' · ')
    : payLabel(order, T, currency);
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold" style={{ color: cancelled ? C.red : C.sub }}>
      {icon}{text}
    </span>
  );
}

export function OrderCard({
  order, T, currency, acceptMins, busy, onOpen, onPrimary, onNoShow, routeStop, onAdjustEta, showItems,
}: {
  order: Order; T: CounterText; currency: string; acceptMins: number; busy: boolean;
  onOpen: () => void; onPrimary: (kind: PrimaryKind) => void;
  /** Solo en el tablero: "No vino a buscarlo" en un pickup envejecido. */
  onNoShow?: () => void;
  routeStop?: { stop: number; of: number };
  /** Columna Preparando: − / + del tiempo al lado del botón (total de minutos desde la aceptación). */
  onAdjustEta?: (o: Order, totalMins: number) => void;
  /** Solo el tablero (Nuevos y Preparando): los platos en la tarjeta. Historial y Programados, no. */
  showItems?: boolean;
}) {
  const isNew = order.status === 'pending';
  const allergies = orderAllergies(order);
  const action = primaryAction(order, T, acceptMins);
  const shortNum = shortOrderNumber(order.order_number);
  const stepper = !!onAdjustEta && hasEtaStepper(order);
  // Con − / +, el tiempo que falta va en el control; arriba, cuánto hace que entró.
  const time = stepper
    ? { text: T.minAgo(minsSince(arrivedAt(order))), level: (minsLeft(order) ?? 0) < 0 ? 'late' as const : 'plain' as const }
    : orderTime(order, T);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      className={cn(
        // shrink-0: en la columna con scroll, el WebView de la tablet (Tab A11) encogía
        // las tarjetas a ~28 px y el botón quedaba encima de la siguiente.
        'relative shrink-0 rounded-[22px] px-5 pt-[18px] pb-5 flex flex-col gap-3 text-left cursor-pointer outline-hidden',
        'focus-visible:ring-4 focus-visible:ring-black/20',
      )}
      // Siempre la misma superficie: lo "nuevo" lo dicen el botón Aceptar y el contador de la columna.
      style={{ background: C.surface, boxShadow: time.level === 'late' ? LATE_BAR : undefined }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-bold text-[22px] leading-tight tracking-[-0.015em] truncate" style={{ color: C.ink }}>
          {shortName(order.customer_name, '—')}
        </span>
        {(time.level === 'plain' || stepper) && <TimeText info={{ ...time, level: 'plain' }} />}
      </div>

      {/* El total va fijo a la derecha (sin "·"): así la fila no se parte por un total
          largo en el celular, y si algo baja de línea nunca empieza con un punto suelto. */}
      <div className="flex items-start justify-between gap-3 text-[16px] max-[479px]:text-[15px] font-medium" style={{ color: C.sub }}>
        {/* En el celular la fila puede partirse: sin "·" (separa el espacio), para que
            ninguna línea empiece con un punto suelto. */}
        <div className="min-w-0 flex items-center gap-x-2 max-[479px]:gap-x-2.5 gap-y-0.5 flex-wrap">
          <KindTag order={order} T={T} />
          <span className="tabular-nums">#{shortNum}</span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap"><span aria-hidden className="max-[479px]:hidden" style={{ color: C.faint }}>·</span>{T.items(itemCount(order))}</span>
          <NewCustomerTag order={order} T={T} />
          <ReturningTag order={order} T={T} />
          <PayChip order={order} T={T} currency={currency} />
        </div>
        {isNew && (
          <span className="shrink-0 tabular-nums font-semibold whitespace-nowrap" style={{ color: C.ink }}>{money(Number(order.total), currency)}</span>
        )}
      </div>

      {time.level !== 'plain' && !stepper && <TimeChip info={time} />}

      <CustomerFlagLine order={order} T={T} />
      <DriverLine order={order} T={T} routeStop={routeStop} />

      {showItems && <CardItems order={order} T={T} />}

      {allergies.length > 0 && <AllergyBlock T={T} text={allergies[0]} />}

      {action && stepper && onAdjustEta && (
        // En columna angosta el botón baja a su propia fila: apretado, el + quedaba debajo de "Listo".
        <div className="mt-0.5 flex flex-wrap gap-3">
          <EtaStepper order={order} T={T} busy={busy} onAdjust={onAdjustEta} />
          <button
            type="button"
            disabled={busy}
            onClick={(e) => { e.stopPropagation(); onPrimary(action.kind); }}
            className="flex-[1_0_132px] px-4 h-[52px] rounded-xl font-semibold text-[18px] transition-transform active:scale-[.98] disabled:opacity-50"
            style={{ background: C.fill, color: C.ink }}
          >
            {action.label}
          </button>
        </div>
      )}

      {action && !stepper && (
        <button
          type="button"
          disabled={busy}
          onClick={(e) => { e.stopPropagation(); onPrimary(action.kind); }}
          className="mt-0.5 h-[52px] rounded-xl font-semibold text-[18px] transition-transform active:scale-[.98] disabled:opacity-50"
          style={action.kind === 'accept'
            ? { background: C.accent, color: C.onAccent }
            : { background: C.fill, color: C.ink }}
        >
          {action.label}
        </button>
      )}

      {/* Secundario y callado a propósito: cancela la venta y marca al cliente,
          así que no pesa lo mismo que "Recogido". Se deshace desde el aviso. */}
      {onNoShow && canMarkNoShow(order) && (
        <button
          type="button"
          disabled={busy}
          onClick={(e) => { e.stopPropagation(); onNoShow(); }}
          className="-mt-1 -mb-2 h-11 self-center px-3 text-[16px] font-medium underline underline-offset-4 decoration-1 disabled:opacity-50"
          style={{ color: C.sub }}
        >
          {T.noShow}
        </button>
      )}
    </div>
  );
}

type ColKey = 'new' | 'prep' | 'ready';

/** Ancho de las 3 columnas. Por debajo (tablet parada, celular) va la lista "Ahora". */
const WIDE_QUERY = '(min-width: 880px)';
function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE_QUERY).matches, () => true);
}

/** Pickup en efectivo sin pagar: el mostrador cobra al entregar. */
function collectsAtCounter(order: Order): boolean {
  return order.order_type === 'pickup' && order.payment_method === 'cash'
    && (order as { payment_status?: string }).payment_status !== 'paid';
}

type BoardProps = {
  T: CounterText; currency: string;
  newOrders: Order[]; prepOrders: Order[]; readyOrders: Order[];
  busyIds: Set<string>;
  acceptMinsFor: (o: Order) => number;
  onOpen: (o: Order) => void;
  onPrimary: (o: Order, kind: PrimaryKind) => void;
  onNoShow?: (o: Order) => void;
  routeStops?: Map<string, { stop: number; of: number }>;
  /** − / + del tiempo en las tarjetas de Preparando (tablet acostada). */
  onAdjustEta?: (o: Order, totalMins: number) => void;
  /** Mapa del repartidor en la tarjeta del pedido en camino. */
  map?: BoardMap;
  /** Restaurante que nunca recibió un pedido: el tablero vacío invita a hacer uno (#17). */
  firstOrder?: FirstOrder;
};

type FirstOrder = {
  /** /<slug>: abre la tienda en otra pestaña. */
  menuUrl: string;
  /** menius.app/<slug>, legible para escribirlo en el celular. */
  menuLabel: string;
  /** App Android del Counter: el WebView cargaría el menú ENCIMA del Counter (y el pedido no sonaría). */
  inApp: boolean;
  onFake?: () => void;
};

/**
 * Counter vacío de un restaurante nuevo (#17): en vez de "Sin pedidos activos",
 * abrir el menú propio en otra pestaña y ver llegar el pedido. El pedido falso
 * (counter/demo.ts) queda como atajo; antes solo estaba dentro de Personalizar.
 */
function FirstOrderCard({ T, menuUrl, menuLabel, inApp, onFake }: FirstOrder & { T: CounterText }) {
  return (
    // m-auto (no items-center): si no entra (celular acostado), se scrollea desde arriba sin cortarse.
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col px-4 py-8 [@media(max-height:480px)]:py-3">
      <div className="m-auto w-full max-w-[460px] rounded-[28px] px-5 min-[480px]:px-7 py-8 [@media(max-height:480px)]:py-5 text-center" style={RAISED}>
        <span aria-hidden className="mx-auto w-14 h-14 rounded-full inline-flex items-center justify-center [@media(max-height:480px)]:hidden" style={{ background: C.fill, color: C.ink }}>
          <ShoppingBag className="w-7 h-7" strokeWidth={2} />
        </span>
        <h2 className="mt-4 [@media(max-height:480px)]:mt-0 text-[24px] font-bold tracking-[-0.02em] leading-tight" style={{ color: C.ink }}>{T.firstTitle}</h2>
        <p className="mt-2 text-[17px] leading-snug" style={{ color: C.sub }}>{T.firstBody}</p>
        {inApp ? (
          <div className="mt-6 rounded-2xl px-4 py-3.5" style={{ background: C.fill }}>
            <p className="text-[15px] font-semibold" style={{ color: C.sub }}>{T.firstFromPhone}</p>
            <p className="mt-0.5 text-[20px] font-bold tracking-[-0.01em] break-all" style={{ color: C.ink }}>{menuLabel}</p>
          </div>
        ) : (
          <>
            <a
              href={menuUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 h-14 w-full rounded-2xl inline-flex items-center justify-center gap-2 text-[17px] font-bold"
              style={{ background: C.accent, color: C.onAccent }}
            >
              {T.firstOpenMenu}
              <ExternalLink className="w-[18px] h-[18px]" strokeWidth={2.4} aria-hidden />
            </a>
            <p className="mt-2 text-[15px] font-medium break-all" style={{ color: C.sub }}>{menuLabel}</p>
          </>
        )}
        {onFake && (
          <button type="button" onClick={onFake} className="mt-2 h-12 w-full rounded-2xl text-[16px] font-semibold" style={{ color: C.sub }}>
            {T.firstFake}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Fila de la lista "Ahora": un pedido que ya se aceptó. Nombre y tiempo arriba;
 * tipo, número y lo que no se puede pasar (alergia, cobrar, repartidor) abajo;
 * el botón de siempre a la derecha (gris: el verde es solo para Aceptar).
 */
function CompactRow({ order, T, currency, busy, fresh, tight, onOpen, onPrimary, onNoShow, routeStop }: {
  order: Order; T: CounterText; currency: string; busy: boolean; fresh?: string;
  /** Columna de la tablet acostada (~400 px): botón más angosto para que el nombre no se corte. */
  tight?: boolean;
  onOpen: () => void; onPrimary: (kind: PrimaryKind) => void; onNoShow?: () => void;
  routeStop?: { stop: number; of: number };
}) {
  const action = primaryAction(order, T, 0);
  const allergies = orderAllergies(order);
  const driver = driverInfo(order, T, routeStop);
  const time = orderTime(order, T);
  return (
    <div
      role="button"
      tabIndex={0}
      data-order-id={order.id}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
      className={cn('flex items-center pr-3 py-3 min-h-[80px] cursor-pointer outline-hidden focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-black/20',
        tight ? 'gap-2.5 pl-4' : 'gap-3.5 max-[479px]:gap-2.5 pl-5 max-[479px]:pl-4')}
      style={{
        background: fresh ? `color-mix(in srgb, ${C.accent} 12%, ${C.surface})` : C.surface, transition: 'background-color .6s',
        boxShadow: time.level === 'late' ? LATE_BAR : undefined,
      }}
    >
      <div className="flex-1 min-w-0">
        {fresh && (
          <p className="mb-0.5 text-[12px] font-bold uppercase tracking-[.06em]" style={{ color: C.accentText }}>✓ {fresh}</p>
        )}
        <div className="flex items-baseline gap-3">
          <span className="min-w-0 truncate font-bold text-[20px] max-[479px]:text-[18px] leading-tight tracking-[-0.015em]" style={{ color: C.ink }}>
            {shortName(order.customer_name, '—')}
          </span>
          {time.level === 'plain' && <span className="ml-auto shrink-0"><TimeText info={time} /></span>}
        </div>
        <div className="mt-1 flex items-center gap-x-2.5 gap-y-1 flex-wrap text-[16px] font-medium" style={{ color: C.sub }}>
          <KindTag order={order} T={T} />
          <span className="tabular-nums">#{shortOrderNumber(order.order_number)}</span>
          <NewCustomerTag order={order} T={T} />
          <ReturningTag order={order} T={T} />
          {allergies.length > 0 && (
            // La alergia no se apaga al aceptar: sigue en rojo sólido.
            <span className="max-w-full truncate rounded-lg px-2 py-0.5 text-[15px] font-bold" style={{ background: C.critical, color: C.onCritical }}>
              {T.allergy}: {stripNoteLabel(allergies[0])}
            </span>
          )}
          {collectsAtCounter(order) && order.status === 'ready' && (
            <span className="rounded-lg px-2 py-px text-[15px] font-bold whitespace-nowrap" style={{ color: C.ink, boxShadow: `inset 0 0 0 2px ${C.ink}` }}>
              {T.collect(money(Number(order.total), currency))}
            </span>
          )}
          {driver && (
            <span className="min-w-0 truncate font-semibold" style={{ color: driver.issue ? C.red : driver.moving ? C.blue : C.sub }}>{driver.text}</span>
          )}
        </div>
        {time.level !== 'plain' && <div className="mt-1.5 flex min-w-0"><TimeChip info={time} /></div>}
        {onNoShow && canMarkNoShow(order) && (
          <button
            type="button"
            disabled={busy}
            onClick={(e) => { e.stopPropagation(); onNoShow(); }}
            className="mt-1 h-9 -ml-1 px-1 text-[15px] font-medium underline underline-offset-4 decoration-1 disabled:opacity-50"
            style={{ color: C.sub }}
          >
            {T.noShow}
          </button>
        )}
      </div>
      {action && (
        <button
          type="button"
          disabled={busy}
          onClick={(e) => { e.stopPropagation(); onPrimary(action.kind); }}
          className={cn('flex-none h-14 rounded-xl font-semibold transition-transform active:scale-[.97] disabled:opacity-50',
            tight ? 'w-[104px] text-[16px]' : 'w-[128px] max-[479px]:w-[104px] text-[17px] max-[479px]:text-[16px]')}
          style={{ background: C.fill, color: C.ink }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

/**
 * Lista "Ahora" (tablet parada y celular, Pedro 2026-11-19): antes se veía UNA
 * pestaña y lo aceptado "se escondía" en Preparando/Listos. Ahora todo a la
 * vista, en el orden del trabajo: Nuevos (tarjeta completa) → Preparando →
 * Listos (filas). Lo que acaba de cambiar de sección queda resaltado 3 s.
 * Un pedido nuevo con la lista bajada no la mueve (scroll anchoring del
 * navegador): aparece la píldora "↑ 1 nuevo".
 */
function NarrowList({ T, currency, newOrders, prepOrders, readyOrders, busyIds, acceptMinsFor, onOpen, onPrimary, onNoShow, routeStops }: BoardProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Resaltado de lo que cambió de sección (aceptado → Preparando, listo → Listos).
  const [fresh, setFresh] = useState<Record<string, 'prep' | 'ready'>>({});
  const sectionOf = useRef<Map<string, ColKey> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  useEffect(() => {
    const now = new Map<string, ColKey>();
    newOrders.forEach((o) => now.set(o.id, 'new'));
    prepOrders.forEach((o) => now.set(o.id, 'prep'));
    readyOrders.forEach((o) => now.set(o.id, 'ready'));
    const prev = sectionOf.current;
    sectionOf.current = now;
    if (!prev) return;
    const moved: [string, 'prep' | 'ready'][] = [];
    now.forEach((sec, id) => {
      const before = prev.get(id);
      if (before && before !== sec && sec !== 'new') moved.push([id, sec]);
    });
    if (moved.length === 0) return;
    setFresh((f) => ({ ...f, ...Object.fromEntries(moved) }));
    timers.current.push(setTimeout(() => setFresh((f) => {
      const n = { ...f };
      moved.forEach(([id]) => { delete n[id]; });
      return n;
    }), 3000));
    // Si quedó fuera de la vista, llevarla a la vista (no se mueve si ya se ve).
    requestAnimationFrame(() => {
      const el = scrollRef.current?.querySelector(`[data-order-id="${moved[0][0]}"]`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }, [newOrders, prepOrders, readyOrders]);

  // "↑ 1 nuevo": pedido que entró mientras la lista estaba bajada.
  const [unseen, setUnseen] = useState(0);
  const seenNew = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = newOrders.map((o) => o.id);
    if (!seenNew.current) { seenNew.current = new Set(ids); return; }
    const seen = seenNew.current;
    const added = ids.filter((id) => !seen.has(id));
    ids.forEach((id) => seen.add(id));
    if (added.length > 0 && (scrollRef.current?.scrollTop ?? 0) > 40) setUnseen((u) => u + added.length);
  }, [newOrders]);

  const sections: { key: ColKey; title: string; orders: Order[] }[] = [
    { key: 'new', title: T.colNew, orders: newOrders },
    { key: 'prep', title: T.colPrep, orders: prepOrders },
    { key: 'ready', title: T.colReady, orders: readyOrders },
  ];
  const empty = sections.every((sec) => sec.orders.length === 0);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col" style={{ background: C.bg }}>
      <div
        ref={scrollRef}
        onScroll={(e) => { if (unseen && e.currentTarget.scrollTop < 40) setUnseen(0); }}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 max-[479px]:px-3 pb-6"
      >
        {empty ? (
          <p className="px-4 py-16 text-center text-[17px] font-medium" style={{ color: C.sub }}>{T.emptyAll}</p>
        ) : sections.map((sec) => sec.orders.length === 0 ? null : (
          <section key={sec.key} aria-label={sec.title}>
            <h2 className="flex items-center gap-2 px-1.5 pt-4 pb-2.5 text-[14px] font-bold uppercase tracking-[.07em]" style={{ color: C.sub }}>
              {sec.title}
              {sec.key === 'new' ? (
                <span className="tabular-nums min-w-[24px] h-[24px] px-1.5 rounded-full text-[14px] font-semibold inline-flex items-center justify-center"
                  style={{ background: C.accent, color: C.onAccent }}>{sec.orders.length}</span>
              ) : (
                <span className="tabular-nums" style={{ color: C.ink }}>{sec.orders.length}</span>
              )}
            </h2>
            {sec.key === 'new' ? (
              <div className="flex flex-col gap-3">
                {sec.orders.map((o) => (
                  <OrderCard
                    key={o.id}
                    order={o}
                    T={T}
                    currency={currency}
                    acceptMins={acceptMinsFor(o)}
                    busy={busyIds.has(o.id)}
                    onOpen={() => onOpen(o)}
                    onPrimary={(kind) => onPrimary(o, kind)}
                    showItems
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-[22px] overflow-hidden flex flex-col gap-px" style={{ background: C.line }}>
                {sec.orders.map((o) => (
                  <CompactRow
                    key={o.id}
                    order={o}
                    T={T}
                    currency={currency}
                    busy={busyIds.has(o.id)}
                    fresh={fresh[o.id] === 'prep' ? T.justAccepted : fresh[o.id] === 'ready' ? T.justReady : undefined}
                    onOpen={() => onOpen(o)}
                    onPrimary={(kind) => onPrimary(o, kind)}
                    onNoShow={onNoShow ? () => onNoShow(o) : undefined}
                    routeStop={routeStops?.get(o.id)}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
      {unseen > 0 && (
        <button
          type="button"
          onClick={() => { scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); setUnseen(0); }}
          className="absolute left-1/2 -translate-x-1/2 top-3 h-11 px-5 rounded-full text-[16px] font-bold shadow-lg"
          style={{ background: C.accent, color: C.onAccent }}
        >
          ↑ {T.newAbove(unseen)}
        </button>
      )}
    </div>
  );
}

/**
 * "Necesita atención" (filtro de la vista nueva de Uber, 2026-12-12): atrasado,
 * nuevo esperando ≥5 min, listo sin que lo retiren o sin repartidor, o un
 * problema marcado por el repartidor. Preparando "por vencer" (≤3 min) no:
 * es el ritmo normal de la cocina.
 */
export function needsAttention(order: Order, T: CounterText): boolean {
  const time = orderTime(order, T);
  if (time.level === 'late') return true;
  if (time.level === 'warn' && !['confirmed', 'preparing', 'almost_ready'].includes(order.status)) return true;
  return !!driverInfo(order, T)?.issue;
}

export function CounterBoard(props: BoardProps) {
  const wide = useWide();
  const [onlyAttention, setOnlyAttention] = useState(false);
  const { T } = props;
  // Sin memo a propósito: depende de la hora (el Counter se vuelve a pintar cada pocos segundos).
  const flagged = new Set(
    [...props.newOrders, ...props.prepOrders, ...props.readyOrders].filter((o) => needsAttention(o, T)).map((o) => o.id),
  );
  const total = props.newOrders.length + props.prepOrders.length + props.readyOrders.length;
  // Cuando ya no queda nada que atender, vuelve a "Todos" y se queda ahí (no
  // vuelve a filtrar solo cuando otro pedido se atrase).
  if (onlyAttention && flagged.size === 0) setOnlyAttention(false);
  const active = onlyAttention && flagged.size > 0;
  // Nuevos nunca se filtra: un pedido recién entrado no puede quedar fuera de la vista.
  const shown: BoardProps = active
    ? {
        ...props,
        prepOrders: props.prepOrders.filter((o) => flagged.has(o.id)),
        readyOrders: props.readyOrders.filter((o) => flagged.has(o.id)),
      }
    : props;
  const chip = 'h-11 pl-4 pr-3 rounded-full inline-flex items-center gap-2 text-[16px] font-semibold whitespace-nowrap';
  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: C.bg }}>
      {flagged.size > 0 && (
        <div role="radiogroup" aria-label={T.attnFilter} className="flex-none flex items-center gap-2 px-4 min-[880px]:px-5 pt-1 pb-1.5 overflow-x-auto scrollbar-none">
          <button type="button" role="radio" aria-checked={!active} onClick={() => setOnlyAttention(false)} className={chip}
            style={!active ? { background: C.inverse, color: C.onInverse } : { background: C.fill, color: C.ink }}>
            {T.attnAll}
            <span className="tabular-nums font-medium" style={{ opacity: 0.75 }}>{total}</span>
          </button>
          <button type="button" role="radio" aria-checked={active} onClick={() => setOnlyAttention(true)} className={chip}
            style={active ? { background: C.inverse, color: C.onInverse } : { background: C.warnBg, color: C.warnText, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${C.warnText} 35%, transparent)` }}>
            <AlertTriangle className="w-[18px] h-[18px] flex-none" strokeWidth={2.4} aria-hidden />
            {T.attnOnly}
            <span className="tabular-nums min-w-[24px] h-[24px] px-1.5 rounded-full text-[14px] font-bold inline-flex items-center justify-center"
              style={{ background: C.critical, color: C.onCritical }}>{flagged.size}</span>
          </button>
        </div>
      )}
      {total === 0 && props.firstOrder
        ? <FirstOrderCard T={T} {...props.firstOrder} />
        : wide ? <WideBoard {...shown} /> : <NarrowList {...shown} />}
    </div>
  );
}

/** Tablet acostada (≥880 px): las 3 columnas de siempre. */
function WideBoard({ T, currency, newOrders, prepOrders, readyOrders, busyIds, acceptMinsFor, onOpen, onPrimary, onNoShow, routeStops, onAdjustEta, map }: BoardProps) {
  const cols: { key: ColKey; title: string; empty: string; orders: Order[] }[] = [
    { key: 'new', title: T.colNew, empty: T.emptyNew, orders: newOrders },
    { key: 'prep', title: T.colPrep, empty: T.emptyPrep, orders: prepOrders },
    { key: 'ready', title: T.colReady, empty: T.emptyReady, orders: readyOrders },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col" style={{ background: C.bg }}>
      <div className="flex-1 min-h-0 grid grid-cols-3 gap-5 px-5 pt-2">
        {cols.map((c) => (
          <section key={c.key} aria-label={c.title} className="min-h-0 flex flex-col">
            <header className="flex items-baseline gap-2.5 px-1 pb-3.5">
              <h2 className="text-[24px] font-bold tracking-[-0.02em]" style={{ color: C.ink }}>{c.title}</h2>
              {c.key === 'new' && c.orders.length > 0 ? (
                <span className="self-center tabular-nums min-w-[26px] h-[26px] px-2 rounded-full text-[16px] font-semibold inline-flex items-center justify-center"
                  style={{ background: C.accent, color: C.onAccent }}>
                  {c.orders.length}
                </span>
              ) : (
                <span className="tabular-nums text-[24px] font-medium tracking-[-0.02em]" style={{ color: C.sub }}>{c.orders.length}</span>
              )}
            </header>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-3 pb-4">
              {c.orders.length === 0 ? (
                <p className="px-4 py-10 text-center text-[17px] font-medium" style={{ color: C.sub }}>
                  {c.empty}
                </p>
              ) : c.key !== 'ready' ? (
                // Nuevos y Preparando: tarjeta con los platos (vista nueva de Uber, 2026-12-12);
                // en Preparando, con el − / + del tiempo.
                c.orders.map((o) => (
                  <OrderCard
                    key={o.id}
                    order={o}
                    T={T}
                    currency={currency}
                    acceptMins={acceptMinsFor(o)}
                    busy={busyIds.has(o.id)}
                    onOpen={() => onOpen(o)}
                    onPrimary={(kind) => onPrimary(o, kind)}
                    routeStop={c.key === 'prep' ? routeStops?.get(o.id) : undefined}
                    onAdjustEta={c.key === 'prep' ? onAdjustEta : undefined}
                    showItems
                  />
                ))
              ) : (
                // Listos: compactos, cada uno en su tarjeta; el delivery en la calle con GPS, con su mapa.
                c.orders.map((o) => (map && driverPosition(o) ? (
                  <OnTheWayCard
                    key={o.id}
                    order={o}
                    T={T}
                    currency={currency}
                    busy={busyIds.has(o.id)}
                    onOpen={() => onOpen(o)}
                    onPrimary={(kind) => onPrimary(o, kind)}
                    map={map}
                    routeStop={routeStops?.get(o.id)}
                  />
                ) : (
                  <div key={o.id} className="shrink-0 rounded-[22px] overflow-hidden">
                    <CompactRow
                      order={o}
                      T={T}
                      currency={currency}
                      busy={busyIds.has(o.id)}
                      tight
                      onOpen={() => onOpen(o)}
                      onPrimary={(kind) => onPrimary(o, kind)}
                      onNoShow={onNoShow ? () => onNoShow(o) : undefined}
                      routeStop={routeStops?.get(o.id)}
                    />
                  </div>
                )))
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
