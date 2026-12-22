'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertOctagon, AlertTriangle, Ban, Banknote, Bike, Clock, CreditCard, History, MapPin, Repeat, ShoppingBag, Sparkles, UtensilsCrossed } from 'lucide-react';
import type { Order, OrderItem } from '@/types';
import { WARN_OWNER_MINS } from '@/lib/orders/order-timeouts';
import { lastOrderDate, lastOrderItemsText, parseLastOrder } from '@/lib/customer-last-order';
import { parseUnavailable, UNAVAILABLE_EDITABLE } from '@/lib/orders/item-unavailable';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { customerFlagLabel, type CustomerFlag } from '@/lib/customer-incidents';
import { haversineKm, ROAD_FACTOR } from '@/lib/orders/eta';
import {
  C, type CounterText, PREP_CHOICES, money, scheduledWhen, parseItems, isAllergyText, stripNoteLabel,
  arrivedAt, minsSince, orderKind, kindLabel, type ParsedItem,
} from './ui';
import type { BoardMap } from './CounterBoard';
import { CounterModal, ModalHeader } from './modal';

/**
 * Una sola alerta para todos los pedidos que llegan, con cola: "2 pedidos nuevos ·
 * Viendo 1 de 2". Al aceptar o rechazar aparece el siguiente aquí mismo. "Ver todos"
 * cierra la alerta y deja los pedidos como tarjetas en Nuevos. Nunca acepta solo,
 * salvo que esta tablet tenga auto-aceptar.
 *
 * Diseño "Ticket" (Pedro eligió la dirección B, 2026-12-18): el pedido es un ticket
 * de cocina de papel — tipo grande, nombre, alergias en una franja roja de borde a
 * borde — y a la derecha la decisión. Para que se note desde lejos destella SOLO el
 * fondo (el ticket queda de papel). Lo único en movimiento continuo es la línea de
 * auto-aceptar que se vacía en el botón.
 */
export function NewOrdersAlert({
  queue, T, currency, defaultMins, autoAcceptSecs, paused = false, onAccept, onReject, onSeeAll,
  busyExtra = 0, map, onUnavailable,
}: {
  queue: Order[];
  T: CounterText;
  currency: string;
  defaultMins: (o: Order) => number;
  /** null = auto-aceptar apagado (por defecto). */
  autoAcceptSecs: number | null;
  /** Hay un modal encima (el motivo de "Rechazar"): la cuenta de auto-aceptar se congela. */
  paused?: boolean;
  onAccept: (o: Order, mins: number) => void;
  onReject: (o: Order) => void;
  onSeeAll: () => void;
  /** Minutos que suma el modo Ocupado: se explican junto al tiempo sugerido. */
  busyExtra?: number;
  /** Coordenadas del local y unidades: distancia del delivery. */
  map?: BoardMap;
  /** "Quitar…" en cada plato (etapa 2): abre el mismo diálogo que la hoja del pedido. */
  onUnavailable?: (o: Order, item: OrderItem, name: string) => void;
}) {
  const order = queue[0];

  // Destello: al abrirse la alerta (estado inicial) y cada vez que llegan más pedidos.
  const [flash, setFlash] = useState({ key: 0, on: true });
  const prevLen = useRef(queue.length);
  useEffect(() => {
    if (queue.length > prevLen.current) setFlash((f) => ({ key: f.key + 1, on: true }));
    prevLen.current = queue.length;
  }, [queue.length]);

  // Nadie la atiende: el fondo vuelve a destellar REFLASH_AFTER_MS después de
  // abrirse y luego cada REFLASH_EVERY_MS, hasta aceptar o rechazar todo (la
  // alerta se desmonta). En un diner con ruido el sonido se pierde; el destello
  // se ve desde lejos. Independiente del sonido urgente (urgent_after_seconds).
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const reflash = () => setFlash((f) => ({ key: f.key + 1, on: true }));
    const timeout = setTimeout(() => { reflash(); interval = setInterval(reflash, REFLASH_EVERY_MS); }, REFLASH_AFTER_MS);
    return () => { clearTimeout(timeout); if (interval) clearInterval(interval); };
  }, []);
  useEffect(() => {
    if (!flash.on) return;
    const id = setTimeout(() => setFlash((f) => ({ ...f, on: false })), FLASH_MS);
    return () => clearTimeout(id);
  }, [flash]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={T.newOrders(queue.length)}
      className="fixed inset-0 z-60 flex flex-col"
      style={{
        // --stage: el color del fondo; las muescas del ticket lo dejan ver.
        ['--stage' as string]: flash.on ? C.accent : C.bg,
        background: flash.on ? C.accent : C.bg,
        color: C.ink,
        top: 'var(--demo-offset, 0px)',
        transition: 'background-color .4s ease-out',
      }}
    >
      <style>{`@keyframes counter-drain{from{transform:scaleX(1)}to{transform:scaleX(0)}}`}</style>
      {/* key: cada pedido arranca con su propio tiempo y su propio contador */}
      <AlertBody
        key={order.id}
        order={order}
        index={1}
        total={queue.length}
        T={T}
        currency={currency}
        initialMins={defaultMins(order)}
        autoAcceptSecs={autoAcceptSecs}
        paused={paused}
        onAccept={onAccept}
        onReject={onReject}
        onSeeAll={onSeeAll}
        flashing={flash.on}
        busyExtra={busyExtra}
        map={map}
        onUnavailable={onUnavailable}
      />
    </div>
  );
}

/** Cuánto dura el fondo de color al entrar un pedido (después se desvanece en 400 ms). */
const FLASH_MS = 2000;
/** Sin atender: el primer destello extra (Pedro 2026-12-02: a los 5 s)… */
const REFLASH_AFTER_MS = 5000;
/** …y después cada cuánto vuelve (2 s de color, 6 s sobrio). */
const REFLASH_EVERY_MS = 8000;
/** El cron cancela un pedido sin aceptar a los NOT_ACCEPTED_MINS (order-timeouts): avisar desde
 *  los WARN_OWNER_MINS, a la vez que el correo al dueño (2026-12-22; antes desde los 10 de 15). */
const CANCEL_WARN_MINS = WARN_OWNER_MINS;
/** Tablet acostada baja (≤780 px de alto: incluye el iPad de 768): lo que se esconde mientras está el aviso rojo. */
const SHORT_HIDE = '[@media(min-width:880px)_and_(max-height:780px)]:hidden';
/** Opciones de tiempo que entran en el aviso (ver `choices`). */
const ALERT_CHOICES = 5;

function clockTime(d: Date, locale: string) {
  // En 12 h también en español ("7:57 p. m."): así se lee la hora en un diner de NY.
  return d.toLocaleTimeString([locale], { hour: 'numeric', minute: '2-digit', hour12: true });
}

/** Plato más lento del pedido (el que decide el tiempo sugerido), o null si ninguno tiene tiempo. */
function slowestDish(order: Order): { name: string; mins: number } | null {
  let best: { name: string; mins: number } | null = null;
  for (const it of order.items ?? []) {
    const m = Number((it as { product?: { prep_time_minutes?: number | null } | null }).product?.prep_time_minutes ?? 0);
    if (Number.isFinite(m) && m > 0 && (!best || m > best.mins)) best = { name: it.product?.name ?? '—', mins: m };
  }
  return best;
}

/** Todas las alergias en UNA franja: la del pedido y las de cada plato con su nombre. */
function allergyLine(order: Order, items: ParsedItem[]): string | null {
  const parts: string[] = [];
  if (isAllergyText(order.notes)) parts.push(stripNoteLabel(order.notes));
  for (const it of items) if (it.notes && isAllergyText(it.notes)) parts.push(`${stripNoteLabel(it.notes)} (${it.name})`);
  return parts.length ? parts.join(' · ') : null;
}

function AlertBody({
  order, index, total, T, currency, initialMins, autoAcceptSecs, paused, onAccept, onReject, onSeeAll, flashing,
  busyExtra, map, onUnavailable,
}: {
  order: Order; index: number; total: number; T: CounterText; currency: string;
  initialMins: number; autoAcceptSecs: number | null; paused: boolean;
  onAccept: (o: Order, mins: number) => void; onReject: (o: Order) => void; onSeeAll: () => void;
  /** Fondo en color de acento: el texto que va directo sobre el fondo pasa a onAccent. */
  flashing: boolean;
  busyExtra: number;
  map?: BoardMap;
  onUnavailable?: (o: Order, item: OrderItem, name: string) => void;
}) {
  const [mins, setMins] = useState(initialMins);
  const [drainKey, setDrainKey] = useState(0);
  const [fired, setFired] = useState(false);
  /** Hora en que se acepta solo (null = apagado, en pausa o ya aceptado). */
  const [deadline, setDeadline] = useState<number | null>(null);
  /** "Falta un plato…" abierto: la cuenta de auto-aceptar se congela como con el rechazo. */
  const [missingOpen, setMissingOpen] = useState(false);
  const frozen = paused || missingOpen;
  // Cada fila sabe de qué plato del pedido viene: "Quitar…" va en la primera (los
  // acompañamientos que parseItems separa se quitan con ella), como en OrderSheet.
  const rows = (order.items ?? []).flatMap((src) => parseItems(src).map((it, k) => ({ it, src, main: k === 0 })));
  const items = rows.map((r) => r.it);
  const unavail = onUnavailable && (UNAVAILABLE_EDITABLE as readonly string[]).includes(order.status)
    ? (src: OrderItem, name: string) => onUnavailable(order, src, name) : undefined;
  const paidOnline = (order as { payment_status?: string }).payment_status === 'paid';
  const delivery = order.order_type === 'delivery';

  // Horas y "llegó hace N min" solo en el navegador (con su reloj y su zona horaria; en el
  // servidor no coincidían → error de hidratación). Se refrescan cada 30 s: texto quieto.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);

  // Auto-aceptar con hora límite (no un tic por segundo): el Counter se re-renderiza cada
  // 15 s y con cada cambio en vivo, y eso reiniciaba el tic y atrasaba la aceptación
  // respecto de la línea que se vacía. Lo último de pedido/tiempo/onAccept va por refs.
  const latest = useRef({ order, mins, onAccept });
  useLayoutEffect(() => { latest.current = { order, mins, onAccept }; });
  const remainMs = useRef<number | null>(autoAcceptSecs == null ? null : autoAcceptSecs * 1000);
  const restart = useRef(false);
  const [runKey, setRunKey] = useState(0);
  useEffect(() => {
    // Congelada mientras se elige el motivo del rechazo: antes, a los 30 s
    // aceptaba sola el pedido que estabas rechazando.
    if (autoAcceptSecs == null || fired || frozen) { setDeadline(null); return; }
    if (restart.current) { remainMs.current = autoAcceptSecs * 1000; restart.current = false; }
    const ms = Math.max(0, remainMs.current ?? autoAcceptSecs * 1000);
    const end = Date.now() + ms;
    setDeadline(end);
    const id = setTimeout(() => {
      remainMs.current = 0;
      setFired(true);
      latest.current.onAccept(latest.current.order, latest.current.mins);
    }, ms);
    return () => { clearTimeout(id); remainMs.current = Math.max(0, end - Date.now()); };
  }, [autoAcceptSecs, fired, frozen, runKey]);
  // Se quitó un plato (el total cambió): la cuenta de auto-aceptar vuelve a empezar
  // entera, para que dé tiempo a mirar el pedido nuevo o rechazarlo.
  const prevTotal = useRef(order.total);
  useEffect(() => {
    if (prevTotal.current === order.total) return;
    prevTotal.current = order.total;
    if (autoAcceptSecs == null || fired) return;
    restart.current = true;
    setRunKey((k) => k + 1);
    setDrainKey((k) => k + 1);
  }, [order.total, autoAcceptSecs, fired]);
  const waited = now == null ? 0 : minsSince(arrivedAt(order as Order & { paid_at?: string | null }));
  const cancelWarn = !order.scheduled_for && waited >= CANCEL_WARN_MINS;

  const allChoices: number[] = PREP_CHOICES.includes(mins as (typeof PREP_CHOICES)[number])
    ? [...PREP_CHOICES]
    : [...PREP_CHOICES, mins].sort((a, b) => a - b);
  // Entran 5 filas: con 6, la tablet acostada de 800 px las encoge y corta la
  // última (las filas no bajan de 44 px). Se muestran las 5 más cortas; si el
  // tiempo elegido queda fuera (45, con Ocupado), las 5 más largas.
  const choicesStart = allChoices.indexOf(mins) >= ALERT_CHOICES ? allChoices.length - ALERT_CHOICES : 0;
  const choices = allChoices.slice(choicesStart, choicesStart + ALERT_CHOICES);
  // Elegir otro tiempo vuelve a empezar la cuenta (y la línea).
  const pick = (c: number) => { setMins(c); restart.current = true; setRunKey((k) => k + 1); setDrainKey((k) => k + 1); };
  const accept = () => { if (!fired) { setFired(true); onAccept(order, mins); } };

  // Por qué este tiempo: el plato más lento + lo que suma Ocupado.
  const slow = slowestDish(order);
  const why = slow ? [T.whySlowest(slow.name, slow.mins), busyExtra > 0 ? T.whyBusy(busyExtra) : null].filter((x): x is string => !!x) : null;

  // Hora que acompaña cada opción: "listo 7:57" (ya) o "empezar 8:15" (programado).
  const sched = order.scheduled_for ? new Date(order.scheduled_for) : null;
  const timeFor = (c: number) => (now == null ? '' : sched
    ? T.startAt(clockTime(new Date(sched.getTime() - c * 60_000), T.locale))
    : T.readyAt(clockTime(new Date(now + c * 60_000), T.locale)));

  // Distancia del delivery en línea recta × calles (la misma cuenta que el checkout).
  let dist: string | null = null;
  const o = order as Order & { delivery_lat?: number | null; delivery_lng?: number | null };
  if (delivery && map?.restaurant && o.delivery_lat != null && o.delivery_lng != null) {
    const km = haversineKm(map.restaurant.lat, map.restaurant.lng, Number(o.delivery_lat), Number(o.delivery_lng)) * ROAD_FACTOR;
    dist = map.miles ? `${(km * 0.621371).toFixed(1)} mi` : `${km.toFixed(1)} km`;
  }

  const payLine = paidOnline ? T.paidOnline : T.cash;
  const paySub = paidOnline ? null : delivery ? T.collectOnDelivery : T.collectAtCounter;
  const PayIcon = paidOnline ? CreditCard : Banknote;
  const totalStr = money(Number(order.total), currency);
  const onStage = (normal: string) => ({ color: flashing ? C.onAccent : normal, transition: 'color .4s' });

  return (
    <div className={`flex-1 min-h-0 w-full max-w-[1900px] mx-auto grid grid-rows-[auto_minmax(0,1fr)_auto] gap-2.5 p-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] min-[880px]:pt-[max(20px,env(safe-area-inset-top))] min-[880px]:pb-[max(20px,env(safe-area-inset-bottom))] min-[1181px]:pt-[max(28px,env(safe-area-inset-top))] min-[1181px]:pb-[max(28px,env(safe-area-inset-bottom))] min-[880px]:grid-rows-1 min-[880px]:grid-cols-[minmax(0,1fr)_clamp(380px,33vw,440px)] min-[880px]:gap-5 min-[880px]:p-5 min-[1181px]:gap-7 min-[1181px]:p-7 [@media(max-width:879px)_and_(max-height:520px)]:grid-cols-[minmax(0,1fr)_minmax(300px,42%)] [@media(max-width:879px)_and_(max-height:520px)]:grid-rows-[auto_minmax(0,1fr)]`}
      >

      {/* Celular: la cola arriba, sobre el fondo que destella */}
      <div className={`flex items-center gap-2.5 text-[14px] font-medium min-[880px]:hidden [@media(max-width:879px)_and_(max-height:520px)]:col-span-2`}>
        <span className="inline-flex items-center h-[30px] px-3 rounded-full tabular-nums"
          style={flashing
            ? { background: C.onAccent, color: C.accent, transition: 'background-color .4s, color .4s' }
            : { background: C.accent, color: C.onAccent, transition: 'background-color .4s, color .4s' }}>
          {T.newOrders(total)}
        </span>
        {total > 1 && <span className="font-normal tabular-nums" style={onStage(C.sub)}>{T.ofN(index, total)}</span>}
        <button type="button" onClick={onSeeAll} className="ml-auto h-11 px-3.5 rounded-[10px] text-[14px] font-medium"
          style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
          {T.seeAll}
        </button>
      </div>

      <Ticket order={order} rows={rows} T={T} currency={currency} dist={dist}
        payLine={payLine} paySub={paySub} totalStr={totalStr} mounted={now != null} />

      {/* Decisión */}
      <aside aria-label={T.readyQuestion} className={`min-h-0 min-[880px]:self-start min-[880px]:max-h-full flex flex-col rounded-[14px] p-3 min-[880px]:rounded-xl min-[880px]:px-[22px] min-[880px]:pt-5 min-[880px]:pb-[22px] [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:p-4 [@media(min-width:880px)_and_(max-height:760px)]:p-3.5`}
        style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 0 0 1px ${C.cardEdge}` }}>
        <div className={`hidden min-[880px]:flex items-center gap-3.5`}>
          <span className="flex-none w-[46px] h-[46px] rounded-xl grid place-items-center text-[25px] font-medium tabular-nums" style={{ background: C.accent, color: C.onAccent }}>{total}</span>
          <span className="min-w-0">
            <strong className="block text-[21px] font-medium tracking-[-0.01em] whitespace-nowrap">{T.newOrdersWord(total)}</strong>
            <small className="block mt-0.5 text-[16px] tabular-nums" style={{ color: C.sub }}>
              {total > 1 ? T.viewingOf(index, total) : now != null ? T.arrivedAgo(waited) : ''}
            </small>
          </span>
          <button type="button" onClick={onSeeAll} className="ml-auto h-11 px-4 rounded-[10px] text-[16px] font-medium whitespace-nowrap"
            style={{ boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
            {T.seeAll}
          </button>
        </div>
        <div className={`hidden min-[880px]:block flex-none h-px my-4 [@media(min-height:761px)_and_(max-height:860px)]:my-3 [@media(max-height:760px)]:my-2`} style={{ background: C.line }} />
        <div className={`hidden min-[880px]:block`}>
          <p className="text-[15px] font-medium" style={{ color: C.sub }}>{T.total}</p>
          <p className="mt-0.5 text-[48px] [@media(min-height:761px)_and_(max-height:860px)]:text-[42px] [@media(max-height:760px)]:text-[36px] leading-none font-medium tracking-[-0.03em] tabular-nums">{totalStr}</p>
          <p className="mt-2 flex items-center gap-2.5 text-[22px] font-medium">
            <PayIcon className="w-6 h-6 flex-none" strokeWidth={1.8} style={{ color: C.sub }} aria-hidden />
            {payLine}{paySub && <span className="font-normal" style={{ color: C.sub }}> · {paySub}</span>}
          </p>
        </div>
        <div className={`hidden min-[880px]:block flex-none h-px my-4 [@media(min-height:761px)_and_(max-height:860px)]:my-3 [@media(max-height:760px)]:my-2`} style={{ background: C.line }} />
        {/* Con el aviso rojo, en pantallas bajas se esconden la pregunta y el porqué: la
            lista de tiempos ya se explica sola y así no pierde filas (tablet de 600 px). */}
        <p id="alert-q" className={`hidden min-[880px]:block text-[17px] font-medium ${cancelWarn ? SHORT_HIDE : ''}`}>{T.readyQuestion}</p>
        {why && (
          <p className={`hidden min-[880px]:block mt-0.5 text-[15px] leading-snug ${cancelWarn ? SHORT_HIDE : ''}`} style={{ color: C.sub }}>
            {why.map((w, i) => <span key={i}>{i > 0 ? ' ' : ''}<span className="whitespace-nowrap">{w}</span></span>)}
          </p>
        )}

        <div role="radiogroup" aria-labelledby="alert-q"
          className={`flex gap-[5px] min-[880px]:mt-2.5 min-[880px]:flex-col min-[880px]:gap-0 min-[880px]:rounded-xl min-[880px]:overflow-hidden min-[880px]:shadow-[inset_0_0_0_1px_var(--ring)]`}
          style={{ ['--ring' as string]: C.lineStrong }}>
          {choices.map((c, i) => {
            const on = mins === c;
            return (
              <button key={c} type="button" role="radio" aria-checked={on} onClick={() => pick(c)}
                className={`flex-1 h-14 rounded-[10px] flex flex-col items-center justify-center tabular-nums
                  ${on ? '' : 'shadow-[inset_0_0_0_1px_var(--ring)]'} min-[880px]:shadow-none ${i > 0 ? `min-[880px]:border-t` : ''}
                  min-[880px]:flex-none min-[880px]:h-12 [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:h-10 [@media(min-width:880px)_and_(max-height:760px)]:h-10 min-[880px]:rounded-none min-[880px]:flex-row min-[880px]:justify-between min-[880px]:px-4`}
                style={on ? { background: C.ink, color: C.surface, borderColor: C.ink } : { color: C.ink, borderColor: C.line }}>
                <span className={`flex flex-col items-center min-[880px]:flex-row min-[880px]:items-baseline`}>
                  <b className={`text-[21px] leading-none min-[880px]:text-[24px] [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:text-[22px] [@media(min-width:880px)_and_(max-height:760px)]:text-[20px] tracking-[-0.02em] ${on ? 'font-semibold' : 'font-normal'}`}>{c}</b>
                  <span className={`text-[11px] mt-[3px] min-[880px]:text-[16px] min-[880px]:mt-0 min-[880px]:ml-[5px]`} style={{ color: on ? C.surface : C.sub }}>min</span>
                </span>
                <span className={`hidden min-[880px]:inline text-[16px]`} style={{ color: on ? C.surface : C.sub }}>{timeFor(c)}</span>
              </button>
            );
          })}
        </div>

        <div className={`hidden min-[880px]:block flex-1 min-h-2 max-h-16`} />
        {cancelWarn && (
          <p role="alert" className={`mt-2.5 flex items-center gap-2 rounded-[12px] px-3 py-1.5 text-[15px] min-[880px]:text-[16px] font-semibold leading-snug`} style={{ background: C.critical, color: C.onCritical }}>
            <Clock className="w-[18px] h-[18px] flex-none" strokeWidth={2.25} aria-hidden />
            {T.autoCancelWarn(waited)}
          </p>
        )}
        <button type="button" onClick={accept}
          className={`relative overflow-hidden mt-2.5 w-full h-[74px] rounded-[14px] text-[23px] font-medium tracking-[-0.015em] transition-transform active:scale-[.985]
            min-[880px]:mt-3 min-[880px]:h-28 min-[880px]:text-[32px] [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:h-[88px] [@media(min-width:880px)_and_(max-height:760px)]:h-20 [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:text-[28px] [@media(min-width:880px)_and_(max-height:760px)]:text-[26px]`}
          style={{ background: C.accent, color: C.onAccent }}>
          {T.acceptMin(mins)}
          {autoAcceptSecs != null && !fired && (
            // La ÚNICA cosa en movimiento continuo: la línea de auto-aceptar se vacía.
            <span key={drainKey} aria-hidden className="absolute inset-x-0 bottom-0 h-[5px] min-[880px]:h-1.5 origin-left motion-reduce:hidden"
              style={{
                background: C.onAccent, opacity: 0.62,
                animation: `counter-drain ${autoAcceptSecs}s linear forwards`,
                animationPlayState: frozen ? 'paused' : 'running',
              }} />
          )}
        </button>
        {deadline != null && (
          <p className={`mt-1.5 text-center text-[12px] min-[880px]:mt-2.5 min-[880px]:text-[15px] font-medium tabular-nums`} style={{ color: C.sub }}>
            {T.autoAcceptAt(clockTime(new Date(deadline), T.locale))}
          </p>
        )}
        <div className={`mt-2 min-[880px]:mt-3 grid gap-2 ${unavail ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {/* Un solo botón para "no hay" (no uno por plato: el ticket queda de papel). */}
          {unavail && (
            <button type="button" onClick={() => setMissingOpen(true)}
              className={`h-[46px] px-2 rounded-xl whitespace-nowrap text-[15px] font-medium min-[880px]:h-[54px] min-[880px]:text-[18px] min-[880px]:max-[1180px]:text-[16px] [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:h-[50px] [@media(min-width:880px)_and_(max-height:760px)]:h-12 inline-flex items-center justify-center gap-2`}
              style={{ color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
              <Ban className="w-4 h-4 min-[880px]:w-[18px] min-[880px]:h-[18px] flex-none" strokeWidth={1.8} style={{ color: C.sub }} aria-hidden />{T.missingBtn}
            </button>
          )}
          <button type="button" onClick={() => onReject(order)}
            className={`h-[46px] rounded-xl text-[15px] font-medium min-[880px]:h-[54px] min-[880px]:text-[18px] min-[880px]:max-[1180px]:text-[16px] [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:h-[50px] [@media(min-width:880px)_and_(max-height:760px)]:h-12`}
            style={{ color: C.destructive, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
            {T.reject}
          </button>
        </div>
      </aside>

      {/* ¿Qué plato no hay? Elegir uno abre el mismo diálogo que la hoja del pedido. */}
      {missingOpen && unavail && (
        <CounterModal label={T.missingTitle} onClose={() => setMissingOpen(false)}>
          <ModalHeader title={T.missingTitle} subtitle={T.missingSub} onClose={() => setMissingOpen(false)} closeLabel={T.close} />
          <ul className="px-4 pb-5 overflow-y-auto flex flex-col gap-1.5">
            {rows.filter((r) => r.main).map(({ it, src }) => (
              <li key={src.id}>
                <button type="button" onClick={() => { setMissingOpen(false); unavail(src, it.name); }}
                  className="w-full min-h-[56px] px-4 py-2.5 rounded-xl flex items-baseline gap-3 text-left text-[17px]"
                  style={{ background: C.surface, boxShadow: `inset 0 0 0 1px ${C.line}`, color: C.ink }}>
                  <span className="w-6 flex-none font-semibold tabular-nums">{src.qty}</span>
                  <span className="min-w-0 font-medium">{it.name}{it.variant ? ` · ${it.variant}` : ''}</span>
                </button>
              </li>
            ))}
          </ul>
        </CounterModal>
      )}
    </div>
  );
}

/** Muescas del troquel: dejan ver el fondo (que es lo que destella). */
function Perf() {
  const notch = 'absolute top-0 w-3.5 h-3.5 min-[880px]:w-[22px] min-[880px]:h-[22px] rounded-full';
  const style = { background: 'var(--stage)', boxShadow: `inset 0 0 0 1px ${C.cardEdge}`, transition: 'background-color .4s ease-out' };
  return (
    <div aria-hidden className="flex-none relative h-3.5 min-[880px]:h-[22px]">
      <span className={`${notch} -left-[7px] min-[880px]:-left-[11px]`} style={style} />
      <span className={`${notch} -right-[7px] min-[880px]:-right-[11px]`} style={style} />
      <i className="absolute left-3.5 right-3.5 top-1.5 min-[880px]:left-[22px] min-[880px]:right-[22px] min-[880px]:top-2.5 border-t-2 border-dashed" style={{ borderColor: C.lineStrong }} />
    </div>
  );
}

const PAD = 'px-4 min-[880px]:px-6 min-[1181px]:px-8';

function Ticket({ order, rows, T, currency, dist, payLine, paySub, totalStr, mounted }: {
  order: Order; rows: { it: ParsedItem; src: OrderItem; main: boolean }[]; T: CounterText; currency: string; dist: string | null;
  payLine: string; paySub: string | null; totalStr: string;
  /** Ya en el navegador: recién ahí se escriben horas (si no, error de hidratación). */
  mounted: boolean;
}) {
  const items = rows.map((r) => r.it);
  const allergy = allergyLine(order, items);
  const last = parseLastOrder((order as Order & { customer_last_order?: unknown }).customer_last_order);
  const removed = parseUnavailable((order as { unavailable_items?: unknown }).unavailable_items);
  const note = order.notes?.trim() && !isAllergyText(order.notes) ? stripNoteLabel(order.notes) : null;
  const count = order.customer_order_count ?? 0;
  const fee = Number(order.delivery_fee ?? 0);
  const kind = orderKind(order);
  const KindIcon = kind.key === 'delivery' ? Bike : kind.key === 'pickup' ? ShoppingBag : UtensilsCrossed;
  const flag = (order as Order & { customer_flag?: CustomerFlag | null }).customer_flag;

  // Corte ENTRE platos: la lista muestra solo platos enteros y "+N platos más" ocupa
  // el resto, con los nombres de lo que queda abajo (y su alergia, si tiene). Si no
  // entra ni un plato entero (celular chico o acostado), se desliza el ticket entero.
  const artRef = useRef<HTMLElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const tailRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const lastRef = useRef<HTMLSpanElement>(null);
  /** "La última vez" se saca de este pedido si por ella no entra ni un plato entero (los platos primero). */
  const [lastOffFor, setLastOffFor] = useState<string | null>(null);
  /** Alto real de la barra "+N platos más" (medido): antes era fijo y cortaba su texto. */
  const moreH = useRef(0);
  const refits = useRef(0);
  const [listH, setListH] = useState<number | null>(null);
  const [scrollAll, setScrollAll] = useState(false);
  const [hiddenIdx, setHidden] = useState<number[]>([]);
  // Si se quita un plato desde el aviso, la lista se achica antes de volver a medir: sin índices viejos.
  const hidden = hiddenIdx.filter((i) => i < items.length);
  const dishes = () => Array.from(listRef.current?.querySelectorAll<HTMLElement>(':scope > li[data-dish]') ?? []);

  const updHidden = useCallback(() => {
    const ul = listRef.current;
    if (!ul) return;
    const bottom = ul.scrollTop + ul.clientHeight + 1;
    const next = dishes().flatMap((li, i) => (li.offsetTop + li.offsetHeight > bottom ? [i] : []));
    setHidden((h) => (h.length === next.length && h.every((x, k) => x === next[k]) ? h : next));
  }, []);

  const fit = useCallback(() => {
    const art = artRef.current, w = wrapRef.current, ul = listRef.current, tail = tailRef.current;
    if (!art || !w || !ul || !tail) return;
    // Lo que queda para los platos con el ticket sin deslizar (vale en los dos modos).
    const avail = art.clientHeight - w.offsetTop - tail.offsetHeight;
    const lis = dishes();
    const last = lis[lis.length - 1];
    const pb = parseFloat(getComputedStyle(ul).paddingBottom) || 0;
    if (!last || last.offsetTop + last.offsetHeight + pb <= avail) { setScrollAll(false); setListH(null); setHidden([]); return; }
    const moreMin = moreH.current || ((window.matchMedia?.('(min-width: 880px)').matches ?? true) ? 96 : 64);
    let h = 0;
    for (const li of lis) {
      const b = li.offsetTop + li.offsetHeight;
      if (b <= avail - moreMin) h = b; else break;
    }
    if (h === 0 && lastRef.current && lastRef.current.offsetHeight > 0) { setLastOffFor(order.id); return; }
    if (h === 0) { setScrollAll(true); setListH(null); setHidden([]); return; }
    setScrollAll(false);
    setListH(Math.ceil(h));
  }, [order.id]);

  useLayoutEffect(() => {
    refits.current = 0;
    fit();
    if (typeof document !== 'undefined' && document.fonts) void document.fonts.ready.then(() => fit());
    if (typeof ResizeObserver === 'undefined') return;
    // El ticket, su encabezado (nombre en 2 líneas, alergia larga) y el pie.
    const ro = new ResizeObserver(() => fit());
    for (const el of [artRef.current, headRef.current, wrapRef.current, tailRef.current]) if (el) ro.observe(el);
    return () => ro.disconnect();
  }, [fit, items.length]);
  useLayoutEffect(() => { updHidden(); }, [listH, updHidden, items.length]);
  // La barra se mide ya dibujada; si pide otro alto, se vuelve a cortar (como mucho 3 veces).
  useLayoutEffect(() => {
    const bar = moreRef.current;
    if (!bar || refits.current >= 3) return;
    const h = bar.offsetHeight;
    if (h > 0 && Math.abs(h - moreH.current) > 1) { moreH.current = h; refits.current += 1; fit(); }
  });

  // Todas las alergias de lo que queda abajo, no solo la primera.
  const hiddenAllergies = hidden.flatMap((i) => (items[i].notes && isAllergyText(items[i].notes) ? [stripNoteLabel(items[i].notes as string)] : []));
  const onMore = () => {
    const ul = listRef.current;
    if (!ul) return;
    const smooth: ScrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (hidden.length === 0) ul.scrollTo({ top: 0, behavior: smooth });
    else ul.scrollBy({ top: ul.clientHeight * 0.8, behavior: smooth });
  };

  return (
    <article ref={artRef} aria-label={`#${shortOrderNumber(order.order_number)}`}
      className={`relative min-h-0 flex flex-col rounded-[10px] ${scrollAll ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden'}`} style={{ background: C.surface, boxShadow: `inset 0 0 0 1px ${C.cardEdge}` }}>
      <header ref={headRef} className={`flex-none pt-2.5 pb-2 min-[880px]:pt-[22px] min-[880px]:pb-5 [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:pt-[18px] [@media(min-width:880px)_and_(max-height:760px)]:pt-[18px] [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:pb-4 [@media(min-width:880px)_and_(max-height:760px)]:pb-4 ${PAD}`}>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-[7px] min-[880px]:gap-3 uppercase tracking-[.07em] text-[19px] min-[880px]:text-[28px] min-[1181px]:text-[32px] font-semibold leading-none whitespace-nowrap"
            style={{ color: kind.color }}>
            <KindIcon className="w-[22px] h-[22px] min-[880px]:w-[30px] min-[880px]:h-[30px] min-[1181px]:w-9 min-[1181px]:h-9" strokeWidth={1.8} aria-hidden />
            {kindLabel(order, T)}
          </span>
          {order.scheduled_for && (
            <span className="inline-flex items-center gap-[5px] min-[880px]:gap-2 h-7 min-[880px]:h-10 px-[9px] min-[880px]:px-3.5 rounded-lg whitespace-nowrap text-[13px] min-[880px]:text-[19px] font-semibold tabular-nums"
              style={{ background: C.fill, color: C.ink }}>
              <Clock className="w-3.5 h-3.5 min-[880px]:w-5 min-[880px]:h-5" strokeWidth={1.8} aria-hidden />
              {T.scheduledFor(scheduledWhen(order.scheduled_for, T.locale))}
            </span>
          )}
        </div>
        <h1 className="mt-1.5 min-[880px]:mt-3.5 text-[28px] min-[880px]:text-[52px] min-[1181px]:text-[58px] [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:text-[52px] [@media(min-width:880px)_and_(max-height:760px)]:text-[52px] [@media(min-width:880px)_and_(min-height:761px)_and_(max-height:860px)]:mt-2.5 [@media(min-width:880px)_and_(max-height:760px)]:mt-2.5 leading-[1.02] font-medium tracking-[-0.03em] wrap-break-word line-clamp-2">
          {order.customer_name || '—'}
        </h1>
        <div className="mt-[5px] min-[880px]:mt-2.5 flex items-center gap-x-3 min-[880px]:gap-x-5 gap-y-1 flex-wrap text-[13px] min-[880px]:text-[18px]" style={{ color: C.sub }}>
          {count === 1 ? (
            <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: C.accentText }}>
              <Sparkles className="w-[13px] h-[13px] min-[880px]:w-[18px] min-[880px]:h-[18px]" strokeWidth={1.8} aria-hidden />{T.newCustomer}
            </span>
          ) : count >= 2 ? (
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Repeat className="w-[13px] h-[13px] min-[880px]:w-[18px] min-[880px]:h-[18px]" strokeWidth={1.8} aria-hidden />{T.returning(count)}
            </span>
          ) : null}
          {order.delivery_address && (
            <>
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <MapPin className="w-[13px] h-[13px] min-[880px]:w-[18px] min-[880px]:h-[18px] flex-none" strokeWidth={1.8} aria-hidden />
                <span className="min-w-0">{order.delivery_address}{dist && <span className="tabular-nums whitespace-nowrap"> · {dist}</span>}</span>
              </span>
            </>
          )}
          {count >= 2 && last && mounted && lastOffFor !== order.id && (
            // Una línea (con "…") y fuera en celulares bajos: ahí no dejaba ver ni un plato.
            <span ref={lastRef} className="basis-full flex items-center gap-1.5 min-w-0 [@media(max-width:879px)_and_(max-height:700px)]:hidden [@media(max-height:520px)]:hidden">
              <History className="w-[13px] h-[13px] min-[880px]:w-[18px] min-[880px]:h-[18px] flex-none" strokeWidth={1.8} aria-hidden />
              <span className="min-w-0 truncate">{T.lastTime(lastOrderDate(last.at, T.locale))} {lastOrderItemsText(last.items)}</span>
            </span>
          )}
        </div>
      </header>

      {/* ALERGIA: todas juntas (las del pedido y las de cada plato), banda roja de borde a borde. */}
      {allergy && (
        <p className={`flex-none flex items-center gap-[7px] min-[880px]:gap-3 py-[7px] min-[880px]:py-[13px] text-[15px] min-[880px]:text-[23px] font-medium leading-snug ${PAD}`}
          style={{ background: C.critical, color: C.onCritical }}>
          <AlertOctagon className="w-[18px] h-[18px] min-[880px]:w-[26px] min-[880px]:h-[26px] flex-none" strokeWidth={2.2} aria-hidden />
          <span className="min-w-0"><b className="font-semibold uppercase">{T.allergy}:</b> {allergy}</span>
        </p>
      )}
      {flag && flag.incident_count > 0 && (
        <p className={`flex-none flex items-center gap-2.5 py-1.5 min-[880px]:py-2.5 text-[13px] min-[880px]:text-[18px] font-medium leading-snug ${PAD}`}
          style={{ background: C.warnBg, color: C.warnText }}>
          <AlertTriangle className="w-[15px] h-[15px] min-[880px]:w-5 min-[880px]:h-5 flex-none" strokeWidth={2} aria-hidden />
          <span className="min-w-0">{customerFlagLabel(flag, T.locale.startsWith('en'))}</span>
        </p>
      )}
      {note && (
        <p className="flex-none py-1.5 min-[880px]:py-[11px] pl-[13px] pr-4 min-[880px]:pl-5 min-[880px]:pr-6 min-[1181px]:pl-7 min-[1181px]:pr-8 border-l-[3px] min-[880px]:border-l-4 text-[13px] min-[880px]:text-[19px] font-medium leading-snug"
          style={{ borderColor: C.warnBar }}>
          <span className="font-normal" style={{ color: C.sub }}>{T.orderNote}:</span> {note}
        </p>
      )}
      <Perf />

      <div ref={wrapRef} className={scrollAll ? 'flex-none flex flex-col' : 'flex-1 min-h-0 flex flex-col'}>
        <ul ref={listRef} onScroll={updHidden}
          className={`relative min-h-0 pb-1 min-[880px]:pb-1.5 ${scrollAll ? '' : 'overflow-y-auto overscroll-contain'} ${PAD}`}
          style={scrollAll ? { flex: 'none' } : listH == null ? { flex: '1 1 auto' } : { flex: 'none', height: listH }}>
          {items.map((it, i) => (
            <li key={i} data-dish className={`pt-[9px] pb-2.5 min-[880px]:pt-[13px] min-[880px]:pb-[15px] ${i > 0 ? 'border-t' : ''}`} style={{ borderColor: C.line }}>
              <p className="grid grid-cols-[24px_minmax(0,auto)_1fr_auto] min-[880px]:grid-cols-[40px_minmax(0,auto)_1fr_auto] items-baseline gap-x-[5px] min-[880px]:gap-x-2">
                <span className="text-[16px] min-[880px]:text-[23px] font-semibold tabular-nums">{it.qty}</span>
                <span className="text-[16px] min-[880px]:text-[23px] font-medium tracking-[-0.01em]">{it.name}{it.variant ? ` · ${it.variant}` : ''}</span>
                <span aria-hidden className="self-end mb-[5px] min-[880px]:mb-[7px] min-w-6 border-b-2 border-dotted" style={{ borderColor: C.lineStrong }} />
                <span className="text-[15px] min-[880px]:text-[21px] font-medium tabular-nums">
                  {money(it.lines.length + it.extras.length > 0 ? it.basePrice : it.lineTotal, currency)}
                </span>
              </p>
              {/* Una línea por cosa, como se dice en la cocina, con su precio (lib/modifier-lines). */}
              {[...it.lines, ...it.extras.map((e) => ({ text: `+ ${e.name}`, price: e.price, indent: false }))].map((line, k) => (
                <p key={k} className={`flex justify-between gap-4 text-[13px] min-[880px]:text-[18px] leading-normal ${line.indent ? 'ml-11 min-[880px]:ml-[70px]' : 'ml-[29px] min-[880px]:ml-12'}`} style={{ color: C.sub }}>
                  <span className="min-w-0">{line.text}</span>
                  {line.price > 0 && <span className="tabular-nums shrink-0">{money(line.price, currency)}</span>}
                </p>
              ))}
              {it.notes && (isAllergyText(it.notes) ? (
                <p className="inline-block mt-1.5 ml-[29px] min-[880px]:ml-12 rounded-[7px] min-[880px]:rounded-lg px-2 py-0.5 min-[880px]:px-3 min-[880px]:py-1 text-[13px] min-[880px]:text-[18px] font-semibold"
                  style={{ background: C.critical, color: C.onCritical }}>
                  <b className="font-bold">{T.allergy}:</b> {stripNoteLabel(it.notes)}
                </p>
              ) : (
                <p className="mt-1.5 ml-[29px] min-[880px]:ml-12 text-[13px] min-[880px]:text-[18px] font-semibold">
                  <span className="font-normal" style={{ color: C.sub }}>{T.note}:</span> {stripNoteLabel(it.notes)}
                </p>
              ))}
            </li>
          ))}
          {/* Lo que ya se quitó desde este aviso: tachado, para que nadie lo cocine. */}
          {removed.map((r, k) => (
            <li key={`x${k}`} className="pt-[9px] pb-3.5 min-[880px]:pt-[13px] min-[880px]:pb-[19px] border-t flex items-baseline gap-x-[5px] min-[880px]:gap-x-2" style={{ borderColor: C.line, color: C.sub }}>
              <span className="w-6 min-[880px]:w-10 flex-none text-[16px] min-[880px]:text-[23px] tabular-nums line-through">{r.qty}</span>
              <span className="min-w-0 text-[16px] min-[880px]:text-[23px] line-through">{r.name}{r.variant ? ` · ${r.variant}` : ''}</span>
              <span className="ml-auto flex-none text-[13px] min-[880px]:text-[17px] font-medium">{T.unavRemoved}</span>
            </li>
          ))}
        </ul>
        {/* Lo que sobra queda en blanco (papel) y la barra va abajo con su alto natural. */}
        {listH != null && <div aria-hidden className="flex-1" />}
        {listH != null && (
          <button ref={moreRef} type="button" onClick={onMore}
            className="flex-none flex flex-col items-center justify-start gap-[3px] min-[880px]:gap-1.5 pt-2 pb-2.5 min-[880px]:pt-3 min-[880px]:pb-3.5 text-[14px] min-[880px]:text-[17px] font-medium border-t"
            style={{ background: C.cardHead, borderColor: C.cardEdge, color: C.ink }}>
            <span className="flex items-center gap-3">
              <span className="tabular-nums">{hidden.length > 0 ? `${T.morePlates(hidden.length)} ↓` : `${T.endOfOrder} ↑`}</span>
              {hidden.length > 0 && hiddenAllergies.length > 0 && (
                <span className="rounded-[7px] min-[880px]:rounded-lg px-[7px] py-0.5 min-[880px]:px-2.5 text-[12px] min-[880px]:text-[15px] font-semibold"
                  style={{ background: C.critical, color: C.onCritical }}>
                  {T.allergy}: {hiddenAllergies.join(' · ')}
                </span>
              )}
            </span>
            {hidden.length > 0 && (
              <span className="max-w-full px-3.5 min-[880px]:px-6 text-[12px] min-[880px]:text-[16px] font-normal leading-[1.45] text-center line-clamp-2" style={{ color: C.sub }}>
                {hidden.map((i) => `${items[i].qty}×\u00a0${items[i].name.replace(/ /g, '\u00a0')}`).join(' · ')}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Pie: si el ticket se desliza entero, queda pegado abajo (cobro y total siempre a la vista). */}
      <div ref={tailRef} className={scrollAll ? 'sticky bottom-0 flex-none' : 'flex-none'} style={{ background: C.surface }}>
      {scrollAll && <div aria-hidden className="absolute -top-6 inset-x-0 h-6 pointer-events-none" style={{ background: `linear-gradient(to bottom, transparent, ${C.surface})` }} />}
      <Perf />
      {/* Ticket deslizable: cuántos platos hay (en celulares chicos no entra ni uno entero). */}
      {scrollAll && <p className="-mt-0.5 mb-1 text-center text-[13px] font-medium tabular-nums" style={{ color: C.sub }}>{T.swipePlates(items.length)}</p>}
      <footer className={`flex-none flex justify-between items-end min-[880px]:items-center gap-4 pb-2 min-[880px]:pt-1 min-[880px]:pb-[18px] text-[16px] ${PAD}`} style={{ color: C.sub }}>
        <span className="hidden min-[1181px]:inline tabular-nums">
          #{shortOrderNumber(order.order_number)}{mounted && <> · {T.receivedAt(clockTime(new Date(arrivedAt(order as Order & { paid_at?: string | null })), T.locale))}</>}
        </span>
        <span className="hidden min-[880px]:inline ml-auto tabular-nums">
          {kind.key === 'delivery' && fee > 0 && <>{T.deliveryFee} {money(fee, currency)} · </>}<b className="font-semibold" style={{ color: C.ink }}>{T.total} {totalStr}</b>
        </span>
        {/* Celular: el panel de la derecha no está, el cobro va al pie del ticket */}
        <span className="min-[880px]:hidden text-[18px] font-semibold leading-tight" style={{ color: C.ink }}>
          {payLine}{paySub && <span className="block text-[14px] font-medium">{paySub}</span>}
        </span>
        <span className="min-[880px]:hidden text-right">
          <span className="block text-[11px] uppercase tracking-[.07em]">{T.total}</span>
          <span className="block text-[28px] font-medium tracking-[-0.02em] leading-[1.05] tabular-nums" style={{ color: C.ink }}>{totalStr}</span>
        </span>
      </footer>
      </div>
    </article>
  );
}
