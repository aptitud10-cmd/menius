'use client';

import { useState, type ReactNode } from 'react';
import { Printer, MoreHorizontal, X, Phone, Send, Pencil, Bike, History, Ban, LifeBuoy, AlertTriangle, Undo2, MapPin, ShoppingBag } from 'lucide-react';
import { prettyPhone } from '@/lib/phone-format';
import type { Order, OrderItem } from '@/types';
import { parseUnavailable, UNAVAILABLE_EDITABLE } from '@/lib/orders/item-unavailable';
import {
  C, RAISED, type CounterText, PREP_CHOICES, money, parseItems, isAllergyText, stripNoteLabel,
  minsSince, minsLeft, isClosed, arrivedAt, itemCount,
} from './ui';
import { KindTag, NewCustomerTag, ReturningTag } from './KindTag';
import { DriverMapBox, driverPosition, type Coords } from './DriverMap';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { storedCancelReasonForStaff } from '@/lib/orders/refund-reasons';
import { PhotoViewer } from './PhotoViewer';
import { primaryAction, CustomerFlagLine, AllergyBlock, StatusTag, PayChip, type PrimaryKind } from './CounterBoard';

export interface SheetMoreActions {
  onResendNotice?: () => void;
  onEditItems?: () => void;
  onAssignDriver?: () => void;
  /** Abre Ayuda de MENIUS con el número de este pedido. */
  onHelp?: () => void;
  /** Pickup en curso sin "I'm here": el cliente llegó al mostrador o llamó desde afuera. */
  onCancel?: () => void;
  /** Pedido ya entregado y pagado con Stripe: "Reembolsar" (todo o una parte). */
  onRefund?: () => void;
  /** Pedido en curso pagado con Stripe: "Devolver una parte" (para todo se cancela). */
  onPartRefund?: () => void;
}

export function OrderSheet({
  order, T, currency, taxLabel, busy, acceptMins, onClose, onPrint, onAccept, onPrimary, onAdjustEta,
  more, historySlot, map, onUnavailable,
}: {
  order: Order; T: CounterText; currency: string; taxLabel?: string; busy: boolean;
  acceptMins: number;
  onClose: () => void;
  onPrint: () => void;
  onAccept: (o: Order, mins: number) => void;
  onPrimary: (o: Order, kind: PrimaryKind) => void;
  /** total de minutos desde que se creó el pedido */
  onAdjustEta: (o: Order, totalMins: number, delta: number) => void;
  more: SheetMoreActions;
  historySlot?: ReactNode;
  /** Mapa del repartidor (en lugar de la caja de la dirección mientras va en camino con GPS). */
  map?: {
    restaurant: Coords | null; dark: boolean; miles: boolean;
    /** Tocar al repartidor o el mapa: abre su mapa grande con las paradas (estilo Uber, 2026-12-17). */
    onOpenDriver?: () => void;
    routeStop?: { stop: number; of: number };
  };
  /** "No hay" un plato: abre la ventana que lo quita del pedido (tanda 3 Uber). */
  onUnavailable?: (item: OrderItem, name: string) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [mins, setMins] = useState(acceptMins);
  // Cada fila sabe de qué plato del pedido viene: "No hay" va en la primera
  // (los platos de acompañamiento que parseItems separa se quitan con ella).
  const rows = (order.items ?? []).flatMap((src) => parseItems(src).map((it, k) => ({ it, src, main: k === 0 })));
  const items = rows.map((r) => r.it);
  const canUnavail = !!onUnavailable && (UNAVAILABLE_EDITABLE as readonly string[]).includes(order.status);
  const removed = parseUnavailable((order as { unavailable_items?: unknown }).unavailable_items);
  const action = primaryAction(order, T, mins);
  const shortNum = shortOrderNumber(order.order_number);
  const cancelled = order.status === 'cancelled';
  const cancelReason = (order as { cancellation_reason?: string | null }).cancellation_reason?.trim();
  // Motivos del sistema (no aceptado a tiempo, cierre automático) no se muestran como texto del dueño.
  const shownReason = cancelReason && !['not_accepted', 'auto_closed'].includes(cancelReason)
    ? storedCancelReasonForStaff(cancelReason, T.locale.startsWith('en')) : '';
  const isPrep = ['confirmed', 'preparing', 'almost_ready'].includes(order.status);
  const left = minsLeft(order);
  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  const phone = order.customer_phone?.trim();
  const drv = order as Order & { driver_delivered_at?: string | null; delivery_photo_url?: string | null; driver_issue?: string | null; delivery_proof?: string | null; driver_declined_name?: string | null; driver_failure_detail?: string | null };
  const drvOpen = !['delivered', 'completed', 'cancelled'].includes(order.status);
  const drvFailWhy = drv.driver_issue === 'failed' && drv.driver_failure_detail ? T.failDetail(drv.driver_failure_detail) : '';
  const drvIssue = drv.driver_issue && drvOpen ? [T.driverIssue(drv.driver_issue), drvFailWhy].filter(Boolean).join(' · ') || undefined
    // "No puedo" desde la app: queda sin repartidor hasta que asignen otro.
    : !order.driver_name && drv.driver_declined_name && drvOpen ? T.driverDeclined(drv.driver_declined_name)
    : undefined;

  // Sin "Llamar al cliente": la tablet no tiene línea y, dentro de la app
  // Android, un enlace tel: tumba la página del WebView. El número va a la
  // vista, grande, para marcarlo desde el teléfono del local.
  const moreItems: { label: string; icon: ReactNode; onClick?: () => void; href?: string; danger?: boolean }[] = [];
  if (more.onResendNotice) moreItems.push({ label: T.resendNotice, icon: <Send className="w-5 h-5" />, onClick: more.onResendNotice });
  if (more.onEditItems) moreItems.push({ label: T.editItems, icon: <Pencil className="w-5 h-5" />, onClick: more.onEditItems });
  if (more.onAssignDriver) moreItems.push({ label: T.assignDriver, icon: <Bike className="w-5 h-5" />, onClick: more.onAssignDriver });
  if (historySlot) moreItems.push({ label: T.statusHistory, icon: <History className="w-5 h-5" />, onClick: () => setShowHistory((v) => !v) });
  if (more.onRefund) moreItems.push({ label: T.refund, icon: <Undo2 className="w-5 h-5" />, onClick: more.onRefund });
  if (more.onPartRefund) moreItems.push({ label: T.partRefund, icon: <Undo2 className="w-5 h-5" />, onClick: more.onPartRefund });
  if (more.onHelp) moreItems.push({ label: T.orderHelp, icon: <LifeBuoy className="w-5 h-5" />, onClick: more.onHelp });
  if (more.onCancel) moreItems.push({ label: order.status === 'pending' ? T.rejectOrder : T.cancelOrder, icon: <Ban className="w-5 h-5" />, onClick: more.onCancel, danger: true });

  const footer = !isClosed(order) && !!action;
  const tipLabel = order.order_type === 'delivery' ? T.tipDriver : order.order_type === 'pickup' ? T.tipStaff : T.tip;
  const hdrBtn = 'h-11 min-w-11 px-2.5 sm:px-3 flex-none rounded-lg inline-flex items-center justify-center gap-2 text-[15px] font-medium';

  // Tablet acostada (≥880 px): pantalla completa como la tablet de Uber (maqueta 2026-12-17):
  // el pedido a la izquierda y una columna a la derecha con el tiempo, el repartidor con su
  // mapa, el cliente y la acción abajo. Más angosto: una columna con la acción fija abajo.
  // El envoltorio del scroll se vuelve `contents` en la grilla ancha.
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={order.customer_name || T.customer}>
      <button type="button" aria-label={T.close} className="absolute inset-0 cursor-default" style={{ background: C.scrim }} onClick={onClose} />

      <div className={`relative h-full w-full max-w-[1440px] flex flex-col min-[880px]:grid min-[880px]:grid-cols-[minmax(0,1fr)_340px] min-[1100px]:grid-cols-[minmax(0,1fr)_380px] min-[1600px]:grid-cols-[minmax(0,1fr)_460px] min-[880px]:grid-rows-[auto_minmax(0,1fr)_auto]`}
        style={{ background: C.surface, color: C.ink, boxShadow: `-1px 0 0 ${C.raisedEdge}, -24px 0 48px rgba(0,0,0,.28)` }}>
        {/* Encabezado */}
        <header className="flex-none min-[880px]:col-start-1 min-[880px]:row-start-1 px-3 sm:px-5 min-[880px]:pl-4 min-[880px]:pr-6 pb-3"
          style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}>
          <div className="flex items-center gap-1 sm:gap-2">
            <button type="button" onClick={onClose} aria-label={T.close} className="h-11 w-11 flex-none rounded-full inline-flex items-center justify-center" style={{ color: C.ink }}>
              <X className="w-6 h-6" strokeWidth={1.8} />
            </button>
            <div className="min-w-0 flex-1 flex items-center gap-x-3 gap-y-1 flex-wrap">
              {/* En el celular el nombre baja a dos líneas en vez de cortarse ("Maria Gon…"). */}
              <h2 className="min-w-0 text-[22px] sm:text-[25px] font-medium leading-tight tracking-[-0.02em] line-clamp-2 sm:line-clamp-1 wrap-break-word">
                {order.customer_name || '—'} <span className="font-normal tabular-nums" style={{ color: C.sub }}>· #{shortNum}</span>
              </h2>
              <StatusTag order={order} T={T} />
            </div>
            <button type="button" onClick={onPrint} aria-label={T.print} className={hdrBtn} style={{ color: C.ink }}>
              <Printer className="w-5 h-5" strokeWidth={1.8} /> <span className="hidden sm:inline">{T.print}</span>
            </button>
            {moreItems.length > 0 && (
              <div className="relative">
                <button type="button" aria-expanded={moreOpen} aria-label={T.more} onClick={() => setMoreOpen((v) => !v)}
                  className={hdrBtn} style={{ color: C.ink, background: moreOpen ? C.fill : undefined }}>
                  <MoreHorizontal className="w-5 h-5" strokeWidth={1.8} /> <span className="hidden sm:inline">{T.more}</span>
                </button>
                {moreOpen && (
                  <>
                    <button type="button" aria-label={T.close} className="fixed inset-0 z-10 cursor-default" onClick={() => setMoreOpen(false)} />
                    <div className="absolute right-0 top-[52px] z-20 w-[300px] max-h-[calc(100dvh-96px)] overflow-y-auto overscroll-contain rounded-2xl p-2" style={RAISED}>
                      {moreItems.map((m, i) => {
                        const cls = 'w-full h-14 [@media(max-height:500px)]:h-11 px-3 rounded-xl flex items-center gap-3 text-[17px] font-medium text-left';
                        const style = { color: m.danger ? C.destructive : C.ink };
                        return m.href ? (
                          <a key={i} href={m.href} className={cls} style={style} onClick={() => setMoreOpen(false)}>{m.icon}{m.label}</a>
                        ) : (
                          <button key={i} type="button" className={cls} style={style}
                            onClick={() => { setMoreOpen(false); m.onClick?.(); }}>
                            {m.icon}{m.label}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          {/* Datos del pedido en una fila, como la tablet de Uber. */}
          <div className="mt-1.5 pl-1 min-[880px]:pl-[52px] flex items-center gap-x-4 gap-y-1 flex-wrap text-[14px]" style={{ color: C.sub }}>
            <KindTag order={order} T={T} quiet />
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><ShoppingBag className="w-4 h-4" strokeWidth={1.8} aria-hidden />{T.items(itemCount(order))}</span>
            <NewCustomerTag order={order} T={T} />
            <ReturningTag order={order} T={T} />
            <PayChip order={order} T={T} currency={currency} />
            <span className="tabular-nums whitespace-nowrap">{T.minAgo(minsSince(arrivedAt(order)))}</span>
            {order.scheduled_for && (
              <span className="whitespace-nowrap font-medium" style={{ color: C.ink }}>{T.scheduledFor(new Date(order.scheduled_for).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}</span>
            )}
          </div>
          {/* Antes un pedido cancelado no lo decía en ningún lado. */}
          {cancelled && (
            <p className="mt-1.5 pl-1 min-[880px]:pl-[52px] flex items-center gap-1.5 text-[15px] font-medium" style={{ color: C.red }}>
              <Ban className="w-4 h-4 flex-none" strokeWidth={2} aria-hidden />
              <span className="min-w-0 line-clamp-2">{shownReason ? T.payCancelledReason(shownReason) : T.payCancelled}</span>
            </p>
          )}
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain min-[880px]:contents">
          {/* El pedido */}
          <main className="min-w-0 px-4 sm:px-6 min-[880px]:pl-[68px] min-[880px]:pr-8 pt-2 pb-6 flex flex-col gap-3 min-[880px]:col-start-1 min-[880px]:row-start-2 min-[880px]:row-span-2 min-[880px]:min-h-0 min-[880px]:overflow-y-auto min-[880px]:overscroll-contain">
            <CustomerFlagLine order={order} T={T} size="lg" />
            {order.notes?.trim() && (isAllergyText(order.notes)
              ? <AllergyBlock T={T} text={order.notes} size="lg" />
              : (
                <p className="text-[16px] rounded-[10px] px-4 py-3 leading-snug" style={{ background: C.warnBg, color: C.warnText }}>
                  <span className="font-medium">{T.orderNote}:</span> {stripNoteLabel(order.notes)}
                </p>
              ))}
            <ul className="flex flex-col">
              {rows.map(({ it, src, main }, i) => (
                <li key={i} className="grid grid-cols-[36px_1fr] py-3.5 border-t" style={{ borderColor: C.line }}>
                  <span className="text-[17px] tabular-nums leading-snug" style={{ color: C.sub }}>{it.qty} ×</span>
                  <div className="min-w-0 flow-root">
                    {/* Con opciones: precio base arriba, cada cosa con su precio y el total del plato
                        abajo (Pedro 2026-11-13). Sin opciones: el total al lado del nombre. */}
                    {/* Precio (y "No hay") flotando a la derecha: las opciones de abajo lo
                        rodean, sin dejar un hueco debajo del nombre. */}
                    <span className="float-right ml-4 flex flex-col items-end gap-1.5">
                      <span className="text-[16px] tabular-nums leading-snug" style={{ color: C.ink }}>
                        {money(it.lines.length + it.extras.length > 0 ? it.basePrice : it.lineTotal, currency)}
                      </span>
                      {/* Discreto: uno por plato, sin competir con el pedido. */}
                      {canUnavail && main && (
                        <button type="button" onClick={() => onUnavailable!(src, it.name)}
                          className="h-10 -mr-0.5 px-3 rounded-lg inline-flex items-center gap-1.5 text-[14px] font-medium"
                          style={{ color: C.sub, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
                          <Ban className="w-4 h-4" strokeWidth={1.8} aria-hidden />{T.unavBtn}
                        </button>
                      )}
                    </span>
                    <p className="text-[17px] font-medium tracking-[-0.01em] leading-snug">{it.name}{it.variant ? ` · ${it.variant}` : ''}</p>
                    {it.notes && (isAllergyText(it.notes) ? (
                      <div className="mt-1.5"><AllergyBlock T={T} text={it.notes} /></div>
                    ) : (
                      <p className="mt-1 text-[15px] leading-snug" style={{ color: C.warnText }}>
                        <span className="font-medium">{T.note}:</span> {stripNoteLabel(it.notes)}
                      </p>
                    ))}
                    {it.lines.map((line, k) => (
                      <p key={`m${k}`} className={`flex justify-between gap-4 text-[15px] leading-snug mt-1 ${line.indent ? 'pl-5' : ''}`} style={{ color: C.sub }}>
                        <span className="min-w-0">{line.text}</span>
                        {line.price > 0 && <span className="tabular-nums shrink-0">{money(line.price, currency)}</span>}
                      </p>
                    ))}
                    {it.extras.map((e, k) => (
                      <p key={`e${k}`} className="flex justify-between gap-4 text-[15px] leading-snug mt-1" style={{ color: C.sub }}>
                        <span className="min-w-0">+ {e.name}</span>
                        {e.price > 0 && <span className="tabular-nums shrink-0">{money(e.price, currency)}</span>}
                      </p>
                    ))}
                    {it.lines.length + it.extras.length > 0 && (
                      <p className="clear-both flex justify-between gap-4 text-[15px] font-medium mt-2 pt-2 border-t border-dashed" style={{ borderColor: C.line }}>
                        <span>{it.qty > 1 ? `${it.qty} × ${money(it.lineTotal / it.qty, currency)}` : T.itemTotal}</span>
                        <span className="tabular-nums">{money(it.lineTotal, currency)}</span>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {removed.length > 0 && (
              <section className="pt-3 border-t" style={{ borderColor: C.line }}>
                <h3 className="text-[14px] mb-1" style={{ color: C.sub }}>{T.unavRemoved}</h3>
                <ul className="flex flex-col gap-1">
                  {removed.map((r, k) => (
                    <li key={k} className="flex justify-between gap-4 text-[15px] leading-snug">
                      <span className="min-w-0 line-through" style={{ color: C.sub }}>{r.qty} × {r.name}{r.variant ? ` · ${r.variant}` : ''}</span>
                      <span className="tabular-nums shrink-0" style={{ color: C.sub }}>−{money(r.amount, currency)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="border-t pt-3 flex flex-col min-[560px]:flex-row min-[560px]:items-start gap-4" style={{ borderColor: C.line }}>
              {order.include_utensils
                ? <p className="text-[14px] min-[560px]:flex-1" style={{ color: C.sub }}>{T.utensilsYes}</p>
                : <span className="hidden min-[560px]:block min-[560px]:flex-1" />}
              {/* Cuenta, debajo del pedido (como la tablet de Uber). */}
              <div className="w-full min-[560px]:max-w-[320px] flex flex-col gap-1">
                <dl className="text-[15px] flex flex-col gap-1" style={{ color: C.sub }}>
                  {Math.abs(subtotal - Number(order.total)) > 0.009 && <Row k={T.subtotal} v={money(subtotal, currency)} />}
                  {(order.tax_amount ?? 0) > 0 && <Row k={taxLabel || T.tax} v={money(order.tax_amount!, currency)} />}
                  {(order.delivery_fee ?? 0) > 0 && <Row k={T.deliveryFee} v={money(order.delivery_fee!, currency)} />}
                  {(order.discount_amount ?? 0) > 0 && <Row k={T.discount} v={`−${money(order.discount_amount!, currency)}`} />}
                  {(order.tip_amount ?? 0) > 0 && <Row k={tipLabel} v={money(order.tip_amount!, currency)} />}
                </dl>
                <div className="flex items-baseline justify-between mt-1 pt-2 border-t" style={{ borderColor: C.line }}>
                  <span className="text-[16px] font-medium">{T.total}</span>
                  <span className="text-[24px] font-medium tracking-[-0.02em] tabular-nums">{money(Number(order.total), currency)}</span>
                </div>
                {/* Solo entregado: en curso, devolver todo es cancelar (prueba de Pedro 2026-12-16). */}
                {more.onRefund && (
                  <button type="button" onClick={more.onRefund}
                    className="mt-2 h-11 rounded-[10px] inline-flex items-center justify-center gap-2 font-medium text-[15px]"
                    style={{ color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
                    <Undo2 className="w-[18px] h-[18px]" strokeWidth={1.8} aria-hidden />{T.refund}
                  </button>
                )}
              </div>
            </div>
            {showHistory && historySlot}
          </main>

          {/* Columna derecha: tiempo, repartidor con su mapa, dirección y cliente. */}
          <aside className={`min-w-0 px-4 sm:px-6 min-[880px]:px-5 pt-4 pb-5 min-[880px]:pt-5 flex flex-col gap-5 border-t min-[880px]:border-t-0 min-[880px]:border-l min-[880px]:col-start-2 min-[880px]:row-start-1 ${footer ? 'min-[880px]:row-span-2' : 'min-[880px]:row-span-3'} min-[880px]:min-h-0 min-[880px]:overflow-y-auto min-[880px]:overscroll-contain min-[880px]:bg-[var(--kds-card-head,#F7F7F9)]`}
            style={{ borderColor: C.line }}>
            {isPrep && left != null && (
              <Sec k={T.time}>
                <p className="text-[22px] font-medium tracking-[-0.02em] tabular-nums" style={{ color: left < 0 ? C.red : C.ink }}>
                  {left < 0 ? T.late(-left) : T.readyIn(left)}
                </p>
                <div className="grid grid-cols-5 gap-1.5 mt-2">
                  {/* −5: salió antes (pickups rápidos). Como el − de las tarjetas: no baja de 5 min. */}
                  {[-5, 5, 10, 15, 20].map((add) => (
                    <button key={add} type="button" disabled={busy || (add < 0 && left <= 5)}
                      aria-label={add < 0 ? T.lessTime : undefined}
                      // Minutos desde la ACEPTACIÓN (como minsLeft, el email y el seguimiento):
                      // transcurrido + lo que faltaba (0 si ya estaba atrasado) + lo agregado.
                      // Antes sumaba también la espera en Nuevos (created_at).
                      onClick={() => onAdjustEta(order, (Number(order.estimated_ready_minutes ?? 0) - left) + Math.max(0, left) + add, add)}
                      className="h-11 rounded-[10px] font-medium text-[15px] tabular-nums disabled:opacity-50"
                      style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
                      {add < 0 ? `−${-add}` : `+${add}`}
                    </button>
                  ))}
                </div>
              </Sec>
            )}

            {map && driverPosition(order) ? (
              <DriverMapBox order={order} T={T} restaurant={map.restaurant} dark={map.dark} miles={map.miles}
                onOpenDriver={map.onOpenDriver} routeStop={map.routeStop} issue={drvIssue} />
            ) : order.order_type === 'delivery' && order.delivery_address && (
              <Sec k={T.address}>
                {/* Sin "Abrir mapa": en la app Android abría Google Maps encima
                    del Counter. El repartidor navega desde su propia página. */}
                <p className="flex gap-2 text-[16px] leading-snug select-text">
                  <MapPin className="w-[18px] h-[18px] flex-none mt-0.5" style={{ color: C.sub }} strokeWidth={1.8} aria-hidden />
                  <span className="min-w-0">{order.delivery_address}</span>
                </p>
                {(order.driver_name || order.driver_picked_up_at || drv.driver_delivered_at) && (
                  <p className="text-[15px] mt-1.5" style={{ color: C.sub }}>
                    {T.driver}{order.driver_name ? <>: <span className="font-medium" style={{ color: C.ink }}>{order.driver_name}</span></> : ''}
                    {drv.driver_delivered_at
                      ? ` · ${T.delivered} ${new Date(drv.driver_delivered_at).toLocaleTimeString(T.locale, { hour: '2-digit', minute: '2-digit' })}${drv.delivery_proof === 'hand' ? ` · ${T.proofHand}` : drv.delivery_proof === 'photo' ? ` · ${T.proofPhoto}` : ''}`
                      : order.driver_at_door_at ? ` · ${T.driverAtDoor}` : order.driver_picked_up_at ? ` · ${T.driverOnWay}` : ''}
                  </p>
                )}
                {/* Antes solo estaba en "Más" y no se encontraba (prueba 7). */}
                {more.onAssignDriver && !order.driver_name && (
                  <button type="button" onClick={more.onAssignDriver}
                    className="mt-3 h-11 rounded-[10px] inline-flex items-center justify-center gap-2 font-medium text-[15px]"
                    style={{ background: C.surface, color: C.ink, boxShadow: `inset 0 0 0 1px ${C.lineStrong}` }}>
                    <Bike className="w-[18px] h-[18px]" strokeWidth={1.8} aria-hidden />{T.assignDriver}
                  </button>
                )}
                {drvIssue && (
                  <p role="status" className="mt-1.5 flex items-center gap-2 text-[15px] font-medium" style={{ color: C.red }}>
                    <AlertTriangle className="w-4 h-4 flex-none" strokeWidth={2} aria-hidden />{drvIssue}
                  </p>
                )}
                {/* Prueba de entrega: si el cliente dice "no me llegó", acá está la foto. */}
                {drv.delivery_photo_url && (
                  <button type="button" onClick={() => setPhotoOpen(true)} className="mt-2 block w-full text-left">
                    <span className="text-[14px]" style={{ color: C.sub }}>{T.deliveryPhoto}</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={drv.delivery_photo_url} alt={T.deliveryPhoto} className="mt-1 w-full max-h-48 object-cover rounded-lg" />
                  </button>
                )}
              </Sec>
            )}

            <Sec k={T.customer}>
              <p className="text-[16px] font-medium">{order.customer_name || '—'}</p>
              {phone && (
                <p className="mt-1 flex items-center gap-2 text-[18px] font-medium tabular-nums select-text" style={{ color: C.ink }}>
                  <Phone className="w-[18px] h-[18px] flex-none" style={{ color: C.sub }} strokeWidth={1.8} aria-hidden />
                  {prettyPhone(phone)}
                </p>
              )}
            </Sec>
          </aside>
        </div>

        {/* Acción principal: siempre abajo (en la tablet acostada, abajo de la columna derecha). */}
        {footer && action && (
          <footer className="flex-none px-4 sm:px-5 pt-3 min-[880px]:pt-2 flex flex-col gap-3 min-[880px]:col-start-2 min-[880px]:row-start-3 border-t min-[880px]:border-t-0 min-[880px]:border-l min-[880px]:bg-[var(--kds-card-head,#F7F7F9)]"
            style={{ borderColor: C.line, paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
            {order.status === 'pending' && (
              <div className="grid grid-cols-6 gap-0.5 p-1 rounded-xl" role="radiogroup" aria-label={T.readyQuestion} style={{ background: C.fill }}>
                {PREP_CHOICES.map((c) => {
                  const on = mins === c;
                  return (
                    <button key={c} type="button" role="radio" aria-checked={on} onClick={() => setMins(c)}
                      className="h-11 rounded-[9px] tabular-nums flex flex-col items-center justify-center leading-none"
                      style={on
                        ? { background: C.thumb, color: C.ink, boxShadow: C.thumbShadow, fontWeight: 600 }
                        : { color: C.ink, fontWeight: 400 }}>
                      {/* 6 opciones: a 47 px de ancho "45 min" no entra en una línea → número arriba, "min" abajo. */}
                      <span className="text-[17px]">{c}</span>
                      <span className="mt-[3px] text-[11px]" style={{ color: on ? C.ink : C.sub }}>min</span>
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => (action.kind === 'accept' ? onAccept(order, mins) : onPrimary(order, action.kind))}
              className="h-14 rounded-xl font-medium text-[18px] transition-transform active:scale-[.99] disabled:opacity-50"
              style={action.kind === 'accept' ? { background: C.accent, color: C.onAccent } : { background: C.inverse, color: C.onInverse }}
            >
              {action.label}
            </button>
          </footer>
        )}
      </div>
      {photoOpen && drv.delivery_photo_url && (
        <PhotoViewer src={drv.delivery_photo_url} T={T} driver={order.driver_name}
          deliveredAt={drv.driver_delivered_at} address={order.delivery_address} onClose={() => setPhotoOpen(false)} />
      )}
    </div>
  );
}

/** Sección de la columna derecha: título gris chico y el contenido, sin caja. */
function Sec({ k, children }: { k: string; children: ReactNode }) {
  return (
    <section className="flex flex-col">
      <h3 className="text-[13px] mb-1.5" style={{ color: C.sub }}>{k}</h3>
      {children}
    </section>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3"><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>
  );
}
