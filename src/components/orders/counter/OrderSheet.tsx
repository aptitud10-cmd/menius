'use client';

import { useState, type ReactNode } from 'react';
import { Printer, MoreHorizontal, X, Phone, Send, Pencil, Bike, History, Ban, LifeBuoy, AlertTriangle, Undo2 } from 'lucide-react';
import { prettyPhone } from '@/lib/phone-format';
import type { Order, OrderItem } from '@/types';
import { parseUnavailable, UNAVAILABLE_EDITABLE } from '@/lib/orders/item-unavailable';
import {
  C, RAISED, type CounterText, PREP_CHOICES, money, parseItems, isAllergyText, stripNoteLabel,
  minsSince, minsLeft, isClosed, payLabel, arrivedAt,
} from './ui';
import { KindTag, NewCustomerTag, ReturningTag } from './KindTag';
import { DriverMapBox, driverPosition, type Coords } from './DriverMap';
import { shortOrderNumber } from '@/lib/orders/short-number';
import { storedCancelReasonForStaff } from '@/lib/orders/refund-reasons';
import { PhotoViewer } from './PhotoViewer';
import { primaryAction, CustomerFlagLine, AllergyBlock, type PrimaryKind } from './CounterBoard';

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
  onAdjustEta: (o: Order, totalMins: number) => void;
  more: SheetMoreActions;
  historySlot?: ReactNode;
  /** Mapa del repartidor (en lugar de la caja de la dirección mientras va en camino con GPS). */
  map?: { restaurant: Coords | null; dark: boolean; miles: boolean; onFullMap?: () => void };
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

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={order.customer_name || T.customer}>
      <button type="button" aria-label={T.close} className="absolute inset-0 cursor-default" style={{ background: C.scrim }} onClick={onClose} />

      <div className="relative h-full w-full min-[880px]:w-[min(820px,90vw)] flex flex-col" style={{ background: C.bg, color: C.ink, boxShadow: `-1px 0 0 ${C.raisedEdge}, -24px 0 48px rgba(0,0,0,.28)` }}>
        {/* Encabezado */}
        <header className="flex-none flex items-center gap-2 sm:gap-3 px-4 sm:px-5 pb-2 sm:pb-0 min-h-[80px]" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              {/* En el celular el nombre baja a dos líneas en vez de cortarse ("Maria Gon…"). */}
              <h2 className="font-bold text-[22px] sm:text-[26px] leading-tight tracking-[-0.02em] line-clamp-2 sm:line-clamp-1 wrap-break-word">{order.customer_name || '—'}</h2>
              <KindTag order={order} T={T} />
              <NewCustomerTag order={order} T={T} />
              <ReturningTag order={order} T={T} />
            </div>
            <p className="text-[16px] font-medium tabular-nums" style={{ color: C.sub }}>
              #{shortNum} · {T.minAgo(minsSince(arrivedAt(order)))}
              {order.scheduled_for && ` · ${T.scheduledFor(new Date(order.scheduled_for).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}`}
            </p>
            {/* Antes un pedido cancelado no lo decía en ningún lado. */}
            {cancelled && (
              <p className="mt-0.5 flex items-center gap-1.5 text-[16px] font-semibold" style={{ color: C.red }}>
                <Ban className="w-4 h-4 flex-none" strokeWidth={2.4} aria-hidden />
                <span className="min-w-0 line-clamp-2">{shownReason ? T.payCancelledReason(shownReason) : T.payCancelled}</span>
              </p>
            )}
          </div>
          <button type="button" onClick={onPrint} aria-label={T.print} className="h-12 w-12 sm:w-auto sm:px-4 flex-none rounded-full inline-flex items-center justify-center gap-2 font-semibold text-[16px]" style={{ background: C.fill, color: C.ink }}>
            <Printer className="w-5 h-5" /> <span className="hidden sm:inline">{T.print}</span>
          </button>
          {moreItems.length > 0 && (
            <div className="relative">
              <button type="button" aria-expanded={moreOpen} aria-label={T.more} onClick={() => setMoreOpen((v) => !v)}
                className="h-12 w-12 sm:w-auto sm:px-4 flex-none rounded-full inline-flex items-center justify-center gap-2 font-semibold text-[16px]" style={{ background: C.fill, color: C.ink }}>
                <MoreHorizontal className="w-5 h-5" /> <span className="hidden sm:inline">{T.more}</span>
              </button>
              {moreOpen && (
                <>
                  <button type="button" aria-label={T.close} className="fixed inset-0 z-10 cursor-default" onClick={() => setMoreOpen(false)} />
                  <div className="absolute right-0 top-[60px] z-20 w-[300px] max-h-[calc(100dvh-96px)] overflow-y-auto overscroll-contain rounded-2xl p-2" style={RAISED}>
                    {moreItems.map((m, i) => {
                      const cls = 'w-full h-14 [@media(max-height:500px)]:h-11 px-3 rounded-xl flex items-center gap-3 text-[17px] font-semibold text-left';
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
          <button type="button" onClick={onClose} aria-label={T.close} className="h-12 w-12 sm:w-auto sm:px-4 flex-none rounded-full inline-flex items-center justify-center gap-2 font-semibold text-[16px]" style={{ background: C.fill, color: C.ink }}>
            <X className="w-5 h-5" /> <span className="hidden sm:inline">{T.close}</span>
          </button>
        </header>

        {/* Cuerpo */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div className="grid grid-cols-1 min-[880px]:grid-cols-[1fr_280px] gap-5 p-5">
            <div className="min-w-0 flex flex-col gap-3">
              <CustomerFlagLine order={order} T={T} />
              {order.notes?.trim() && (isAllergyText(order.notes)
                ? <AllergyBlock T={T} text={order.notes} size="lg" />
                : (
                  <p className="text-[18px] font-semibold rounded-xl px-4 py-3 leading-snug" style={{ background: C.surface, color: C.ink }}>
                    <span className="font-medium" style={{ color: C.sub }}>{T.orderNote}:</span> {stripNoteLabel(order.notes)}
                  </p>
                ))}
              <ul className="flex flex-col rounded-[22px] px-4" style={{ background: C.surface }}>
                {rows.map(({ it, src, main }, i) => (
                  <li key={i} className={`grid grid-cols-[44px_1fr] gap-3 py-3.5 ${i > 0 ? 'border-t' : ''}`} style={{ borderColor: C.line }}>
                    <span className="w-11 h-11 rounded-xl inline-flex items-center justify-center font-bold text-[20px] tabular-nums" style={{ background: C.fill, color: C.ink }}>{it.qty}</span>
                    <div className="min-w-0 flow-root">
                      {/* Con opciones: precio base arriba, cada cosa con su precio y el total del plato
                          abajo (Pedro 2026-11-13). Sin opciones: el total al lado del nombre. */}
                      {/* Precio (y "No hay") flotando a la derecha: las opciones de abajo lo
                          rodean, sin dejar un hueco debajo del nombre. */}
                      <span className="float-right ml-4 flex flex-col items-end gap-1">
                        <span className="text-[17px] font-medium tabular-nums pt-0.5" style={{ color: C.sub }}>
                          {money(it.lines.length + it.extras.length > 0 ? it.basePrice : it.lineTotal, currency)}
                        </span>
                        {/* Discreto: uno por plato, sin competir con el pedido. */}
                        {canUnavail && main && (
                          <button type="button" onClick={() => onUnavailable!(src, it.name)}
                            className="h-10 -mr-1 px-4 rounded-full inline-flex items-center text-[15px] font-semibold whitespace-nowrap"
                            style={{ background: C.fill, color: C.ink }}>
                            {T.unavBtn}
                          </button>
                        )}
                      </span>
                      <p className="text-[20px] font-semibold tracking-[-0.01em] leading-snug">{it.name}{it.variant ? ` · ${it.variant}` : ''}</p>
                      {it.notes && (isAllergyText(it.notes) ? (
                        <div className="mt-1.5"><AllergyBlock T={T} text={it.notes} /></div>
                      ) : (
                        <p className="mt-1.5 text-[17px] font-semibold leading-snug" style={{ color: C.ink }}>
                          <span className="font-medium" style={{ color: C.sub }}>{T.note}:</span> {stripNoteLabel(it.notes)}
                        </p>
                      ))}
                      {it.lines.map((line, k) => (
                        <p key={`m${k}`} className={`flex justify-between gap-4 text-[17px] leading-snug mt-1 ${line.indent ? 'pl-6' : ''}`} style={{ color: C.ink }}>
                          <span className="min-w-0">{line.text}</span>
                          {line.price > 0 && <span className="tabular-nums shrink-0" style={{ color: C.sub }}>{money(line.price, currency)}</span>}
                        </p>
                      ))}
                      {it.extras.map((e, k) => (
                        <p key={`e${k}`} className="flex justify-between gap-4 text-[17px] leading-snug mt-1" style={{ color: C.ink }}>
                          <span className="min-w-0">+ {e.name}</span>
                          {e.price > 0 && <span className="tabular-nums shrink-0" style={{ color: C.sub }}>{money(e.price, currency)}</span>}
                        </p>
                      ))}
                      {it.lines.length + it.extras.length > 0 && (
                        <p className="clear-both flex justify-between gap-4 text-[17px] font-semibold mt-2 pt-2 border-t" style={{ borderColor: C.line }}>
                          <span>{it.qty > 1 ? `${it.qty} × ${money(it.lineTotal / it.qty, currency)}` : T.itemTotal}</span>
                          <span className="tabular-nums">{money(it.lineTotal, currency)}</span>
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {removed.length > 0 && (
                <section className="rounded-[22px] px-4 py-3" style={{ background: C.surface }}>
                  <h3 className="text-[14px] font-semibold mb-1" style={{ color: C.sub }}>{T.unavRemoved}</h3>
                  <ul className="flex flex-col gap-1">
                    {removed.map((r, k) => (
                      <li key={k} className="flex justify-between gap-4 text-[17px] leading-snug">
                        <span className="min-w-0 line-through" style={{ color: C.sub }}>{r.qty} × {r.name}{r.variant ? ` · ${r.variant}` : ''}</span>
                        <span className="tabular-nums shrink-0" style={{ color: C.sub }}>−{money(r.amount, currency)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {order.include_utensils && <p className="text-[16px] font-medium" style={{ color: C.sub }}>{T.utensilsYes}</p>}
              {showHistory && historySlot}
            </div>

            <aside className="flex flex-col gap-3">
              {isPrep && left != null && (
                <Box k={T.time}>
                  <p className="text-[22px] font-bold tabular-nums" style={{ color: left < 0 ? C.red : C.ink }}>
                    {left < 0 ? T.late(-left) : T.readyIn(left)}
                  </p>
                  <div className="grid grid-cols-5 gap-1.5 mt-1.5">
                    {/* −5: salió antes (pickups rápidos). Como el − de las tarjetas: no baja de 5 min. */}
                    {[-5, 5, 10, 15, 20].map((add) => (
                      <button key={add} type="button" disabled={busy || (add < 0 && left <= 5)}
                        aria-label={add < 0 ? T.lessTime : undefined}
                        // Minutos desde la ACEPTACIÓN (como minsLeft, el email y el seguimiento):
                        // transcurrido + lo que faltaba (0 si ya estaba atrasado) + lo agregado.
                        // Antes sumaba también la espera en Nuevos (created_at).
                        onClick={() => onAdjustEta(order, (Number(order.estimated_ready_minutes ?? 0) - left) + Math.max(0, left) + add)}
                        className="h-12 rounded-xl font-semibold text-[16px] tabular-nums disabled:opacity-50" style={{ background: C.fill, color: C.ink }}>
                        {add < 0 ? `−${-add}` : `+${add}`}
                      </button>
                    ))}
                  </div>
                </Box>
              )}

              <Box k={T.customer}>
                <p className="text-[18px] font-semibold">{order.customer_name || '—'}</p>
                {phone && (
                  <p className="mt-1 flex items-center gap-2 text-[20px] font-semibold tabular-nums select-text" style={{ color: C.ink }}>
                    <Phone className="w-[18px] h-[18px] flex-none" style={{ color: C.sub }} aria-hidden />
                    {prettyPhone(phone)}
                  </p>
                )}
              </Box>

              {map && driverPosition(order) ? (
                <DriverMapBox order={order} T={T} restaurant={map.restaurant} dark={map.dark} miles={map.miles}
                  onFullMap={map.onFullMap} issue={drvIssue} />
              ) : order.order_type === 'delivery' && order.delivery_address && (
                <Box k={T.address}>
                  {/* Sin "Abrir mapa": en la app Android abría Google Maps encima
                      del Counter. El repartidor navega desde su propia página. */}
                  <p className="text-[17px] font-medium leading-snug select-text">{order.delivery_address}</p>
                  {(order.driver_name || order.driver_picked_up_at || drv.driver_delivered_at) && (
                    <p className="text-[15px] mt-1.5" style={{ color: C.sub }}>
                      {T.driver}{order.driver_name ? <>: <b style={{ color: C.ink }}>{order.driver_name}</b></> : ''}
                      {drv.driver_delivered_at
                        ? ` · ${T.delivered} ${new Date(drv.driver_delivered_at).toLocaleTimeString(T.locale, { hour: '2-digit', minute: '2-digit' })}${drv.delivery_proof === 'hand' ? ` · ${T.proofHand}` : drv.delivery_proof === 'photo' ? ` · ${T.proofPhoto}` : ''}`
                        : order.driver_at_door_at ? ` · ${T.driverAtDoor}` : order.driver_picked_up_at ? ` · ${T.driverOnWay}` : ''}
                    </p>
                  )}
                  {/* Antes solo estaba en "Más" y no se encontraba (prueba 7). */}
                  {more.onAssignDriver && !order.driver_name && (
                    <button type="button" onClick={more.onAssignDriver}
                      className="mt-3 h-12 rounded-xl inline-flex items-center justify-center gap-2 font-semibold text-[16px]"
                      style={{ background: C.fill, color: C.ink }}>
                      <Bike className="w-[18px] h-[18px]" aria-hidden />{T.assignDriver}
                    </button>
                  )}
                  {drvIssue && (
                    <p role="status" className="mt-1.5 flex items-center gap-2 text-[15px] font-semibold" style={{ color: C.red }}>
                      <AlertTriangle className="w-4 h-4 flex-none" strokeWidth={2.4} aria-hidden />{drvIssue}
                    </p>
                  )}
                  {/* Prueba de entrega: si el cliente dice "no me llegó", acá está la foto. */}
                  {drv.delivery_photo_url && (
                    <button type="button" onClick={() => setPhotoOpen(true)} className="mt-2 block w-full text-left">
                      <span className="text-[15px] font-semibold" style={{ color: C.sub }}>{T.deliveryPhoto}</span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={drv.delivery_photo_url} alt={T.deliveryPhoto} className="mt-1 w-full max-h-48 object-cover rounded-lg" />
                    </button>
                  )}
                </Box>
              )}

              <Box k={T.payment}>
                <p className="text-[17px] font-semibold">{payLabel(order, T, currency)}</p>
                <dl className="mt-1 text-[15px] flex flex-col gap-0.5" style={{ color: C.sub }}>
                  {Math.abs(subtotal - Number(order.total)) > 0.009 && <Row k={T.subtotal} v={money(subtotal, currency)} />}
                  {(order.tax_amount ?? 0) > 0 && <Row k={taxLabel || T.tax} v={money(order.tax_amount!, currency)} />}
                  {(order.delivery_fee ?? 0) > 0 && <Row k={T.deliveryFee} v={money(order.delivery_fee!, currency)} />}
                  {(order.discount_amount ?? 0) > 0 && <Row k={T.discount} v={`−${money(order.discount_amount!, currency)}`} />}
                  {(order.tip_amount ?? 0) > 0 && <Row k={order.order_type === 'delivery' ? T.tipDriver : order.order_type === 'pickup' ? T.tipStaff : T.tip} v={money(order.tip_amount!, currency)} />}
                </dl>
                <div className="flex items-baseline justify-between mt-1.5 pt-1.5 border-t" style={{ borderColor: C.line }}>
                  <span className="text-[15px] font-semibold">{T.total}</span>
                  <span className="text-[26px] font-bold tracking-[-0.02em] tabular-nums">{money(Number(order.total), currency)}</span>
                </div>
                {/* Solo entregado: en curso, devolver todo es cancelar (prueba de Pedro 2026-12-16). */}
                {more.onRefund && (
                  <button type="button" onClick={more.onRefund}
                    className="mt-3 h-12 rounded-xl inline-flex items-center justify-center gap-2 font-semibold text-[16px]"
                    style={{ background: C.fill, color: C.ink }}>
                    <Undo2 className="w-[18px] h-[18px]" aria-hidden />{T.refund}
                  </button>
                )}
              </Box>
            </aside>
          </div>
        </div>

        {/* Acción principal: siempre abajo, siempre del mismo tamaño */}
        {!isClosed(order) && action && (
          <footer className="flex-none px-5 pt-4 flex flex-col gap-3" style={{ background: C.surface, boxShadow: `0 -1px 0 ${C.line}`, paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
            {order.status === 'pending' && (
              <div className="grid grid-cols-5 gap-0.5 p-1 rounded-2xl" role="radiogroup" aria-label={T.readyQuestion} style={{ background: C.fill }}>
                {PREP_CHOICES.map((c) => {
                  const on = mins === c;
                  return (
                    <button key={c} type="button" role="radio" aria-checked={on} onClick={() => setMins(c)}
                      className="h-12 rounded-xl text-[19px] tabular-nums"
                      style={on
                        ? { background: C.thumb, color: C.ink, boxShadow: C.thumbShadow, fontWeight: 700 }
                        : { color: C.ink, fontWeight: 500 }}>
                      {c} <span className="text-[13px] font-medium" style={{ color: on ? C.ink : C.sub }}>min</span>
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => (action.kind === 'accept' ? onAccept(order, mins) : onPrimary(order, action.kind))}
              className="h-[76px] rounded-[20px] font-semibold text-[24px] tracking-[-0.015em] transition-transform active:scale-[.99] disabled:opacity-50"
              style={action.kind === 'accept' ? { background: C.accent, color: C.onAccent } : { background: C.fill, color: C.ink }}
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

function Box({ k, children }: { k: string; children: ReactNode }) {
  return (
    <section className="rounded-[22px] p-4 flex flex-col" style={{ background: C.surface }}>
      <h3 className="text-[14px] font-semibold mb-1" style={{ color: C.sub }}>{k}</h3>
      {children}
    </section>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3"><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>
  );
}
