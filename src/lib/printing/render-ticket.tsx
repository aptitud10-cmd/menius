/** @jsxRuntime automatic */
/**
 * Layout del ticket de 80 mm — v4, APROBADO por Pedro 2026-11-19 tras compararlo
 * con los tickets de Grubhub y Uber Eats de Buccaneer (maquetas y porqués en
 * .specify/docs/impresion/ticket-v2/). No se cambia por cuenta propia.
 * v5 (Pedro 2026-11-20, maquetas en ticket-v5/): arriba el bloque negro entero
 * pesaba demasiado y abajo el pie centrado terminaba "en punta". Ahora el ticket
 * va enmarcado entre dos franjas negras finas: arriba tipo + hora, abajo "pide
 * directo". El #número va grande en negro sobre blanco.
 *
 * Jerarquía por tamaño y aire, no por negro. Invertidos SOLO: las dos franjas y la
 * alergia (el único bloque negro grande). Cobro en caja: gruesa = hay que cobrar,
 * fina = ya está pago. Tamaños en px sobre 576 px de ancho (203 dpi: 8 px ≈ 1 mm).
 * Satori: todo div con más de un hijo lleva display:flex. Solo Inter 700 y 900.
 *
 * ticket-html.ts (imprimir desde el navegador) es el mismo diseño: si tocás uno,
 * tocá el otro. La app Android (TicketV2.kt) todavía imprime el v3.
 */
import 'server-only';
import type { CSSProperties, ReactNode } from 'react';
import qrcode from 'qrcode-generator';
import { formatPrice } from '@/lib/utils';
import { prettyPhone } from '@/lib/notifications/customer-email';
import { renderToPng, TICKET_WIDTH } from './render-png';
import { ticketStrings, type TicketStrings } from './ticket-i18n';
import { itemPriceHead, type TicketData, type TicketItem, type TicketLine } from './ticket-data';
import { SUB_ARROW_SVG } from './ticket-html';

const BLACK = '#000';
const WHITE = '#fff';
const PAD = 14;
/** Columna de la cantidad: el nombre del plato y sus líneas arrancan acá. */
const QTY_COL = 62;

/**
 * QR como SVG de módulos negros, en data URI para el <img> de satori (resvg lo
 * rasteriza nítido). Corrección M y 6 px por módulo (~22 mm impreso): se
 * escanea con el celular desde la bolsa.
 */
function qrDataUri(text: string, targetPx?: number): { uri: string; size: number } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 2;
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  const vb = n + quiet * 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" shape-rendering="crispEdges"><rect width="${vb}" height="${vb}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  // Módulos de píxeles enteros: con fracciones el umbral 1-bit deforma los cuadros.
  const px = targetPx ? Math.max(6, Math.floor(targetPx / vb)) : 6;
  return { uri: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, size: vb * px };
}

function Txt({ size, weight = 700, children, style }: { size: number; weight?: 700 | 900; children: ReactNode; style?: CSSProperties }) {
  return <div style={{ display: 'flex', fontSize: size, fontWeight: weight, lineHeight: 1.15, ...style }}>{children}</div>;
}

function Rule({ px = 3, my = 12 }: { px?: number; my?: number }) {
  return <div style={{ display: 'flex', height: px, background: BLACK, margin: `${my}px ${PAD}px` }} />;
}

function AlertIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ marginRight: 12, flexShrink: 0 }}>
      <path d="M12 2 L23 21 L1 21 Z" fill={WHITE} />
      <rect x="10.8" y="8" width="2.4" height="7" fill={BLACK} />
      <rect x="10.8" y="16.6" width="2.4" height="2.4" fill={BLACK} />
    </svg>
  );
}

/** Etiqueta chica de un dato del encabezado: el mismo estilo que "READY BY" en la franja. */
function Label({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <Txt size={20} weight={900} style={{ letterSpacing: 2, lineHeight: 1, ...style }}>{children}</Txt>;
}

/** Columna del número de pedido: entra "000" a 120 px; con más cifras, el número achica. */
const NUM_COL = 250;
const numberSize = (n: string) => (n.length <= 3 ? 120 : n.length === 4 ? 90 : n.length === 5 ? 70 : 48);

/**
 * El nombre va en la columna de la derecha (~277 px): baja de 52 px solo si la palabra más
 * larga no entra ("Christopher"); los nombres de 2 palabras se parten en 2 renglones.
 */
function nameSize(name: string): number {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
  return Math.max(32, Math.min(52, Math.floor(277 / (longest * 0.62))));
}

/** "No onions" / "Sin cebolla": la palabra que quita va en 900, para que no se pase. */
const REMOVAL = /^(no|sin)\s+/i;

const SUB_ARROW_URI = `data:image/svg+xml;utf8,${encodeURIComponent(SUB_ARROW_SVG)}`;

function ModLine({ l, money }: { l: TicketLine; money: (n: number) => string }) {
  const m = REMOVAL.exec(l.text);
  // Los huevos y la carne agregada: más grande, en 900 y con un cuadrado negro a la
  // izquierda, para que no se pierdan entre las demás líneas (Pedro 2026-12-16).
  if (l.key) {
    return (
      <div style={{ display: 'flex', alignItems: 'baseline', fontSize: 27, fontWeight: 900, lineHeight: 1.2, padding: `5px ${PAD}px 1px ${PAD + QTY_COL + (l.indent ? 26 : 0)}px` }}>
        <div style={{ display: 'flex', flex: 1, paddingRight: 12, alignItems: 'baseline' }}>
          <div style={{ display: 'flex', width: 12, height: 12, background: BLACK, marginRight: 10, marginLeft: -22 }} />
          <div style={{ display: 'flex' }}>{l.text}</div>
        </div>
        {l.price > 0 ? <div style={{ display: 'flex' }}>{`+${money(l.price)}`}</div> : null}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', fontSize: 24, fontWeight: 700, lineHeight: 1.2, padding: `2px ${PAD}px 2px ${PAD + QTY_COL + (l.indent ? 26 : 0)}px` }}>
      <div style={{ display: 'flex', flex: 1, paddingRight: 12 }}>
        {l.indent ? <img src={SUB_ARROW_URI} alt="" width={22} height={22} style={{ marginTop: 3, marginRight: 8 }} /> : null}
        {m ? <div style={{ display: 'flex', fontWeight: 900, marginRight: 8 }}>{m[1].toUpperCase()}</div> : null}
        <div style={{ display: 'flex' }}>{m ? l.text.slice(m[0].length) : l.text}</div>
      </div>
      {l.price > 0 ? <div style={{ display: 'flex', fontWeight: 900 }}>{`+${money(l.price)}`}</div> : null}
    </div>
  );
}

/** Cantidad en su columna; más de 1 en caja negra (que no salga una hamburguesa cuando son dos). */
function Qty({ n }: { n: number }) {
  const base: CSSProperties = { display: 'flex', width: 46, height: 42, alignItems: 'center', fontSize: 32, fontWeight: 900 };
  return n > 1
    ? <div style={{ ...base, background: BLACK, color: WHITE, justifyContent: 'center' }}>{String(n)}</div>
    : <div style={base}>{String(n)}</div>;
}

function Item({ item, t, money, first }: { item: TicketItem; t: TicketStrings; money: (n: number) => string; first: boolean }) {
  const price = itemPriceHead(item);
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {first ? null : <div style={{ display: 'flex', height: 2, background: BLACK, margin: `10px ${PAD}px 10px ${PAD + QTY_COL}px` }} />}
      <div style={{ display: 'flex', padding: `0 ${PAD}px`, alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', width: QTY_COL }}><Qty n={item.qty} /></div>
        <Txt size={30} weight={900} style={{ flex: 1, paddingRight: 12, paddingTop: 4 }}>{item.name}</Txt>
        <Txt size={26} style={{ paddingTop: 6 }}>{money(price.head)}</Txt>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 4 }}>
        {item.lines.map((l, i) => <ModLine key={i} l={l} money={money} />)}
      </div>
      {price.total !== null ? (
        <div style={{ display: 'flex', fontSize: 24, fontWeight: 900, lineHeight: 1.2, padding: `4px ${PAD}px 2px ${PAD + QTY_COL}px` }}>
          <div style={{ display: 'flex', flex: 1 }}>{`${t.itemTotal} (×${item.qty})`}</div>
          <div style={{ display: 'flex' }}>{money(price.total)}</div>
        </div>
      ) : null}
      {/* La nota cuelga de su plato: entre dos platos iguales no se sabe de cuál es. */}
      {item.notes ? (
        <div style={{ display: 'flex', border: `3px solid ${BLACK}`, margin: `8px ${PAD}px 0 ${PAD + QTY_COL}px`, padding: '6px 10px', alignItems: 'baseline' }}>
          <Txt size={20} weight={900} style={{ letterSpacing: 1, marginRight: 10 }}>{t.noteLabel}</Txt>
          <Txt size={26} weight={900} style={{ flex: 1 }}>{item.notes}</Txt>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Lo de la derecha del bloque negro: programado o la hora de listo. En mesa el número
 * grande de abajo es la MESA (quien lleva el plato busca la mesa), y el del pedido sube acá.
 */
function heroSide(d: TicketData, t: TicketStrings): [string, string] | null {
  if (d.tableName) return [t.orderLabel, d.shortNumber];
  if (d.scheduledDay && d.scheduledTime) return [d.scheduledDay, d.scheduledTime];
  if (d.readyAt) return [t.readyBy, d.readyAt];
  return null;
}

function OrderTicket({ d }: { d: TicketData }) {
  const t = ticketStrings(d.locale);
  const money = (n: number) => formatPrice(n, d.restaurant.currency);
  const side = heroSide(d, t);

  // Una fila por concepto; envío, descuento y propina solo si el pedido los tiene.
  const totalRows: [string, string][] = [
    [t.subtotal, money(d.totals.subtotal)],
    ...(d.totals.tax > 0 ? [[d.restaurant.taxLabel, money(d.totals.tax)] as [string, string]] : []),
    ...(d.totals.deliveryFee > 0 ? [[t.delivery, money(d.totals.deliveryFee)] as [string, string]] : []),
    ...(d.totals.discount > 0 ? [[t.discount, `-${money(d.totals.discount)}`] as [string, string]] : []),
    ...(d.totals.tip > 0 ? [[t.tip[d.orderType], money(d.totals.tip)] as [string, string]] : []),
  ];
  const TOTALS_COL = 330;

  // Márgenes casi en 0 (Pedro 2026-12-05): arriba la mC-Print3 MCP30 ya deja 11 mm fijos
  // (cabezal → cuchilla) y abajo ESC d 3 avanza hasta la cuchilla; el blanco de la imagen
  // se sumaba a eso y era papel perdido.
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: TICKET_WIDTH, background: WHITE, color: BLACK, fontFamily: 'Inter', paddingTop: 4, paddingBottom: 8 }}>
      {/* 1. Línea chica: el restaurante ya sabe quién es, no es el héroe. */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', padding: `0 ${PAD}px 10px` }}>
        <Txt size={26} weight={900} style={{ flex: 1, paddingRight: 12 }}>{d.restaurant.name.toUpperCase()}</Txt>
        <Txt size={22} style={{ flexShrink: 0 }}>{t.orderVia[d.channel]}</Txt>
      </div>

      {d.kind === 'reprint' ? (
        <div style={{ display: 'flex', border: `6px solid ${BLACK}`, margin: `0 ${PAD - 6}px 8px`, padding: '6px 12px', fontSize: 26, fontWeight: 900, lineHeight: 1.2 }}>
          {`${t.reprint}  ${d.reprintedAt ?? ''}`}
        </div>
      ) : null}

      {d.cancelled ? (
        <div style={{ display: 'flex', justifyContent: 'center', background: BLACK, color: WHITE, margin: `0 ${PAD - 6}px 8px`, padding: '10px 12px', fontSize: 34, fontWeight: 900, lineHeight: 1.2 }}>
          {t.cancelledBanner}
        </div>
      ) : null}

      {/* 2. Franja negra fina: tipo + hora. Si no entra en una línea (español, programado),
          la hora baja a la segunda línea y sigue pegada a la derecha. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', background: BLACK, color: WHITE, padding: `6px ${PAD + 4}px`, margin: `0 ${PAD - 6}px` }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <Txt size={38} weight={900} style={{ letterSpacing: 1 }}>{t.orderType[d.orderType]}</Txt>
          {d.scheduledDay ? (
            <div style={{ display: 'flex', marginLeft: 12, border: `3px solid ${WHITE}`, padding: '0 8px', fontSize: 20, fontWeight: 900 }}>{t.scheduled}</div>
          ) : null}
        </div>
        {side ? (
          <div style={{ display: 'flex', alignItems: 'baseline', marginLeft: 'auto', paddingLeft: 12 }}>
            <Txt size={20} weight={900} style={{ marginRight: 10, whiteSpace: 'nowrap' }}>{side[0]}</Txt>
            <Txt size={38} weight={900} style={{ whiteSpace: 'nowrap' }}>{side[1]}</Txt>
          </div>
        ) : null}
      </div>
      {/* 3. Pedido | cliente, en dos columnas con etiqueta arriba (como READY BY). Pedro
          2026-11-28 eligió esta maqueta (scratchpad header-design/v2-columnas): sin "#", la
          etiqueta dice qué es. La columna del número es de ancho fijo para que la raya caiga
          siempre en el mismo lugar ("006" y "128" miden distinto en Inter). */}
      <div style={{ display: 'flex', alignItems: 'stretch', padding: `18px ${PAD}px 0` }}>
        <div style={{ display: 'flex', flexDirection: 'column', width: NUM_COL, flexShrink: 0 }}>
          <Label>{d.tableName ? t.table : t.orderLabel}</Label>
          <Txt size={numberSize(d.tableName ?? d.shortNumber)} weight={900} style={{ lineHeight: 1, letterSpacing: -3, marginLeft: -5, marginTop: 2 }}>{d.tableName ?? d.shortNumber}</Txt>
        </div>
        <div style={{ display: 'flex', width: 3, background: BLACK }} />
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, paddingLeft: 18 }}>
          {/* Cliente nuevo: la etiqueta misma va en negro (como Uber, que se note). */}
          {d.customerOrders === 1
            ? <div style={{ display: 'flex' }}><Label style={{ background: BLACK, color: WHITE, padding: '2px 6px 0' }}>{t.newCustomer}</Label></div>
            : <Label>{t.customerLabel}</Label>}
          {d.customerName ? (
            <Txt size={nameSize(d.customerName)} weight={900} style={{ lineHeight: 1.05, marginTop: 10 }}>{d.customerName}</Txt>
          ) : null}
          {d.customerPhone ? <Txt size={26} style={{ marginTop: 6 }}>{prettyPhone(d.customerPhone)}</Txt> : null}
          {d.customerOrders && d.customerOrders > 1 ? <Label style={{ marginTop: 12 }}>{t.ordersCount(d.customerOrders)}</Label> : null}
        </div>
      </div>

      {/* 4. Alergia: el otro invertido. Seguridad, no decoración. */}
      {d.allergy ? (
        <div style={{ display: 'flex', alignItems: 'center', background: BLACK, color: WHITE, padding: `8px ${PAD + 4}px`, margin: `12px ${PAD - 6}px 0` }}>
          <AlertIcon size={38} />
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
            <Txt size={22} weight={900} style={{ letterSpacing: 1 }}>{t.allergy}</Txt>
            <Txt size={30} weight={900}>{d.allergy}</Txt>
          </div>
        </div>
      ) : null}

      {/* 5. Delivery: dirección, teléfono, indicaciones y QR arriba (Pedro 2026-11-18). */}
      {d.delivery ? (
        <div style={{ display: 'flex', flexDirection: 'column', margin: `14px ${PAD}px 0` }}>
          <Txt size={22} weight={900} style={{ letterSpacing: 1 }}>{t.deliverTo}</Txt>
          <Txt size={34} weight={900} style={{ marginTop: 2 }}>{d.delivery.address}</Txt>
          {d.delivery.instructions ? (
            <div style={{ display: 'flex', flexDirection: 'column', border: `3px solid ${BLACK}`, padding: '8px 12px', marginTop: 10 }}>
              <Txt size={20} weight={900} style={{ letterSpacing: 1 }}>{t.instructions}</Txt>
              <Txt size={26} weight={900} style={{ marginTop: 2 }}>{d.delivery.instructions}</Txt>
            </div>
          ) : null}
          {d.delivery.driverUrl ? (() => {
            const q = qrDataUri(d.delivery.driverUrl);
            return (
              <div style={{ display: 'flex', alignItems: 'center', marginTop: 12 }}>
                {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
                <img src={q.uri} width={q.size} height={q.size} />
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1, marginLeft: 14 }}>
                  <Txt size={30} weight={900}>{t.driverTitle}</Txt>
                  <Txt size={24} style={{ marginTop: 4 }}>{t.driverHint}</Txt>
                </div>
              </div>
            );
          })() : null}
        </div>
      ) : null}

      {/* 6. Platos: título de sección, columna de cantidad, nombre grande, precio a la derecha. */}
      <Txt size={32} weight={900} style={{ padding: `18px ${PAD}px 0` }}>{t.itemCount(d.itemCount)}</Txt>
      <Rule px={3} my={10} />
      {d.items.map((item, i) => <Item key={i} item={item} t={t} money={money} first={i === 0} />)}
      {d.removed?.length ? (
        // Lo que se quitó: recuadro como la nota, tachado. Así el ticket reimpreso no
        // deja dudas de que ese plato no sale.
        <div style={{ display: 'flex', flexDirection: 'column', border: `3px solid ${BLACK}`, margin: `14px ${PAD}px 0`, padding: '6px 10px' }}>
          <Txt size={20} weight={900} style={{ letterSpacing: 1 }}>{t.soldOut}</Txt>
          {d.removed.map((r, i) => (
            <Txt key={i} size={26} weight={900} style={{ textDecoration: 'line-through' }}>{`${r.qty} × ${r.name}`}</Txt>
          ))}
        </div>
      ) : null}
      {d.orderNotes ? (
        <div style={{ display: 'flex', flexDirection: 'column', border: `3px solid ${BLACK}`, margin: `14px ${PAD}px 0`, padding: '6px 10px' }}>
          <Txt size={20} weight={900} style={{ letterSpacing: 1 }}>{t.orderNote}</Txt>
          <Txt size={26} weight={900}>{d.orderNotes}</Txt>
        </div>
      ) : null}

      {/* 7. Al embolsar: cubiertos. SÍ invertido (hay que hacer algo), NO plano. En mesa no se
          embolsa: los cubiertos ya están en la mesa. */}
      {d.orderType !== 'dine_in' ? (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <Rule px={3} my={14} />
          <div style={{ display: 'flex', padding: `0 ${PAD}px`, alignItems: 'center', justifyContent: 'space-between' }}>
            <Txt size={26}>{t.utensilsLabel}</Txt>
            {d.includeUtensils
              ? <div style={{ display: 'flex', background: BLACK, color: WHITE, padding: '2px 14px', fontSize: 30, fontWeight: 900 }}>{t.yes}</div>
              : <Txt size={30} weight={900} style={{ paddingRight: 14 }}>{t.no}</Txt>}
          </div>
        </div>
      ) : null}

      {/* 8. Totales en una columna a la derecha, con símbolo. */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', padding: `0 ${PAD}px`, marginTop: 4 }}>
        <div style={{ display: 'flex', alignSelf: 'stretch', height: 2, background: BLACK, margin: '14px 0 12px' }} />
        {totalRows.map(([label, value]) => (
          <div key={label} style={{ display: 'flex', width: TOTALS_COL, justifyContent: 'space-between', padding: '1px 0' }}>
            <Txt size={24}>{label}</Txt>
            <Txt size={24}>{value}</Txt>
          </div>
        ))}
        <div style={{ display: 'flex', width: TOTALS_COL, height: 3, background: BLACK, margin: '8px 0' }} />
        <div style={{ display: 'flex', width: TOTALS_COL, justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Txt size={30} weight={900}>{t.total}</Txt>
          <Txt size={36} weight={900}>{money(d.totals.total)}</Txt>
        </div>
      </div>

      {/* 9. Cobro: caja gruesa = cobrar; fina = ya está pago. */}
      {d.payment.kind === 'collect_cash' ? (
        <div style={{ display: 'flex', border: `6px solid ${BLACK}`, margin: `16px ${PAD}px 0`, padding: '8px 14px', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
            <Txt size={30} weight={900} style={{ whiteSpace: 'nowrap' }}>{t.collectCashTitle}</Txt>
            <Txt size={22} style={{ marginTop: 2 }}>{t.cashWho[d.orderType]}</Txt>
          </div>
          <Txt size={46} weight={900} style={{ whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 12 }}>{money(d.payment.amount)}</Txt>
        </div>
      ) : d.payment.kind === 'paid' ? (
        <div style={{ display: 'flex', flexDirection: 'column', border: `3px solid ${BLACK}`, margin: `16px ${PAD}px 0`, padding: '8px 14px' }}>
          <Txt size={34} weight={900}>{t.paidTitle}</Txt>
          <Txt size={22} style={{ marginTop: 2 }}>{t.doNotCharge}</Txt>
        </div>
      ) : d.payment.kind === 'refunded' || d.payment.kind === 'no_charge' ? (
        <div style={{ display: 'flex', flexDirection: 'column', border: `6px solid ${BLACK}`, margin: `16px ${PAD}px 0`, padding: '8px 14px' }}>
          <Txt size={30} weight={900}>{d.payment.kind === 'refunded' ? t.refundedTitle(money(d.payment.amount)) : t.noChargeTitle}</Txt>
          {d.payment.kind === 'refunded' ? <Txt size={22} style={{ marginTop: 2 }}>{t.doNotCharge}</Txt> : null}
        </div>
      ) : (
        <div style={{ display: 'flex', border: `6px solid ${BLACK}`, margin: `16px ${PAD}px 0`, padding: '8px 14px', fontSize: 30, fontWeight: 900, lineHeight: 1.2 }}>
          {t.verifyPayment}
        </div>
      )}

      {/* 9b. Cuadro del motivo (Pedro 2026-12-17): qué se canceló o devolvió, por qué y cuándo. */}
      {(d.voids ?? []).map((v, i) => (
        <div key={`void-${i}`} style={{ display: 'flex', flexDirection: 'column', border: `3px solid ${BLACK}`, margin: `14px ${PAD}px 0`, padding: '6px 10px' }}>
          <Txt size={20} weight={900} style={{ letterSpacing: 1 }}>{v.kind === 'cancel' ? t.voidCancelTitle : t.voidPartialTitle(money(v.amount))}</Txt>
          <Txt size={26} weight={900}>{`${t.reasonLabel}: ${v.reason}`}</Txt>
          {(v.items ?? []).map((it, j) => <Txt key={j} size={24} style={{ marginTop: 2 }}>{it}</Txt>)}
          {v.note ? <Txt size={24} style={{ marginTop: 2 }}>{`“${v.note}”`}</Txt> : null}
          {v.at || v.via ? <Txt size={20} style={{ marginTop: 4 }}>{[v.at, v.via ? t.voidVia[v.via] : ''].filter(Boolean).join(' · ')}</Txt> : null}
        </div>
      ))}

      {/* 10. Pie: cuándo entró y el número largo; gracias y "pide directo" para el cliente. */}
      <Rule px={2} my={16} />
      <div style={{ display: 'flex', padding: `0 ${PAD}px`, justifyContent: 'space-between' }}>
        <Txt size={22}>{`${t.placed} ${d.placedShort}`}</Txt>
        <Txt size={22} style={{ marginLeft: 12 }}>{d.orderNumber}</Txt>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 20, padding: `0 ${PAD}px` }}>
        <Txt size={24} style={{ textAlign: 'center' }}>{t.thanks(d.restaurant.name)}</Txt>
        <Txt size={20} style={{ marginTop: 6 }}>{t.poweredBy}</Txt>
      </div>
      {/* 11. Franja de cierre, igual de fina que la de arriba: base plana, no "en punta". */}
      {d.restaurant.orderDirectUrl ? (
        <div style={{ display: 'flex', justifyContent: 'center', background: BLACK, color: WHITE, margin: `14px ${PAD - 6}px 0`, padding: `8px ${PAD}px` }}>
          <Txt size={28} weight={900} style={{ textAlign: 'center' }}>{`${t.orderDirect}: ${d.restaurant.orderDirectUrl}`}</Txt>
        </div>
      ) : null}
    </div>
  );
}

export type TestTicketData = Pick<TicketData, 'locale' | 'placedAt'> & { restaurant: Pick<TicketData['restaurant'], 'name'> };

function TestTicket({ d }: { d: TestTicketData }) {
  const t = ticketStrings(d.locale);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: TICKET_WIDTH, background: WHITE, color: BLACK, fontFamily: 'Inter', paddingTop: 8, paddingBottom: 48 }}>
      <div style={{ display: 'flex', justifyContent: 'center', fontSize: 40, fontWeight: 900, padding: `0 ${PAD}px 10px` }}>{d.restaurant.name.toUpperCase()}</div>
      <div style={{ display: 'flex', background: BLACK, color: WHITE, fontSize: 72, fontWeight: 900, padding: `4px ${PAD + 6}px`, justifyContent: 'center', lineHeight: 1.15 }}>{t.testPrint}</div>
      <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, padding: `12px ${PAD}px 0` }}>{t.testPrintBody}</div>
      <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, padding: `4px ${PAD}px 0` }}>Ñ á é í ó ú ü — ¿? ¡! $ # @ & ½</div>
      <div style={{ display: 'flex', fontSize: 18, fontWeight: 700, padding: `12px ${PAD}px 0` }}>{d.placedAt}</div>
      <div style={{ display: 'flex', fontSize: 16, fontWeight: 700, padding: `4px ${PAD}px 0` }}>{t.poweredBy}</div>
    </div>
  );
}

export interface QrTicketData {
  locale: 'en' | 'es';
  restaurantName: string;
  /** A dónde lleva el QR (con https://). */
  url: string;
  /** La misma URL sin https://, impresa debajo para quien no escanea. */
  displayUrl: string;
}

/**
 * Hoja con el QR de la tienda (Pedro 2026-12-11): para dar en mano en el
 * mostrador, no para dejar fija en la mesa (el térmico se borra con el tiempo).
 * QR de ~52 mm, solo blanco y negro.
 */
function QrTicket({ d }: { d: QrTicketData }) {
  const t = ticketStrings(d.locale);
  const q = qrDataUri(d.url, 420);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: TICKET_WIDTH, background: WHITE, color: BLACK, fontFamily: 'Inter', paddingTop: 8, paddingBottom: 48 }}>
      <div style={{ display: 'flex', justifyContent: 'center', textAlign: 'center', fontSize: 44, fontWeight: 900, lineHeight: 1.1, padding: `0 ${PAD}px 12px` }}>{d.restaurantName}</div>
      <div style={{ display: 'flex', alignSelf: 'stretch', justifyContent: 'center', background: BLACK, color: WHITE, fontSize: 36, fontWeight: 900, letterSpacing: 2, padding: `6px ${PAD}px`, lineHeight: 1.15 }}>{t.qrScan}</div>
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
      <img src={q.uri} width={q.size} height={q.size} style={{ marginTop: 16 }} />
      <div style={{ display: 'flex', fontSize: 30, fontWeight: 900, marginTop: 8 }}>{t.qrHint}</div>
      <div style={{ display: 'flex', fontSize: 24, fontWeight: 700, marginTop: 6, padding: `0 ${PAD}px` }}>{d.displayUrl}</div>
    </div>
  );
}

/** Hoja del QR de la tienda (kind 'qr') → PNG 1-bit. */
export function renderQrTicketPng(d: QrTicketData): Promise<Buffer> {
  return renderToPng(<QrTicket d={d} />);
}

/** Ticket → PNG 1-bit de 576 px de ancho, listo para CloudPRNT (image/png). */
export function renderTicketPng(d: TicketData): Promise<Buffer> {
  return renderToPng(d.kind === 'test' ? <TestTicket d={d} /> : <OrderTicket d={d} />);
}

/** Ticket de prueba ("Imprimir prueba", F3): solo necesita el restaurante. */
export function renderTestTicketPng(d: TestTicketData): Promise<Buffer> {
  return renderToPng(<TestTicket d={d} />);
}
