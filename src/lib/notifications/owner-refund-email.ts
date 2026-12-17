/**
 * Aviso al DUEÑO cuando se devuelve plata desde la tablet del Counter
 * (reembolsos 2026-12-17). La tablet pide el PIN, pero el PIN se puede ver por
 * encima del hombro: con este correo el dueño se entera de cada devolución que
 * no hizo él y, si no la reconoce, cambia el PIN. Mismo diseño que el aviso de
 * pedido.
 */
import { esc, shortOrderNumber } from './customer-email';
import { BODY, T, infoBlock, link, ownerEmailShell, pill } from './owner-order-email';

export interface OwnerRefundEmailParams {
  restaurantName: string;
  orderNumber: string;
  customerName: string | null;
  /** Ya formateado ("$3.49"). */
  amount: string;
  /** true: se canceló el pedido y se devolvió todo. */
  cancelled: boolean;
  /** Motivo ya traducido para el dueño. */
  reason: string;
  /** Platos elegidos ("1× Papas"), si los hubo. */
  items?: string[];
  /** ISO de la devolución. */
  at: string;
  /** /app/counter (donde se cambia el PIN). */
  pinUrl: string;
  locale?: string | null;
  timezone?: string | null;
}

function title(text: string): string {
  return `<h1 class="ink" style="margin:0;font-family:${BODY};font-size:24px;line-height:1.2;font-weight:700;letter-spacing:-0.4px;color:${T.ink};">${esc(text)}</h1>`;
}

function para(html: string): string {
  return `<p class="sub" style="margin:0;font-family:${BODY};font-size:15px;line-height:1.55;color:${T.sub};">${html}</p>`;
}

function clock(iso: string, en: boolean, timezone?: string | null): string {
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' };
  try {
    return new Date(iso).toLocaleString(en ? 'en-US' : 'es', { ...opts, timeZone: timezone || undefined });
  } catch {
    return new Date(iso).toLocaleString(en ? 'en-US' : 'es', opts);
  }
}

export function buildOwnerRefundEmail(p: OwnerRefundEmailParams): { subject: string; html: string } {
  const en = p.locale === 'en';
  const n = shortOrderNumber(p.orderNumber);
  const subject = en
    ? `${p.amount} refunded on order #${n} from the Counter tablet`
    : `Se devolvieron ${p.amount} del pedido #${n} desde la tablet`;
  const rows = [
    { k: en ? 'Order' : 'Pedido', v: `#${esc(n)}${p.customerName ? ` · ${esc(p.customerName)}` : ''}` },
    { k: en ? 'Refunded' : 'Devuelto', v: `<b>${esc(p.amount)}</b> ${en ? 'to the customer’s card' : 'a la tarjeta del cliente'}${p.cancelled ? (en ? ' · order cancelled' : ' · pedido cancelado') : ''}` },
    { k: en ? 'Reason' : 'Motivo', v: esc(p.reason) },
    ...(p.items?.length ? [{ k: en ? 'Items' : 'Platos', v: p.items.map(esc).join('<br>') }] : []),
    { k: en ? 'When' : 'Cuándo', v: esc(clock(p.at, en, p.timezone)) },
  ];
  const blocks = [
    pill(en ? 'Refund' : 'Devolución', T.dueBg, T.dueFg),
    title(en ? 'A refund was made from the Counter tablet' : 'Se hizo una devolución desde la tablet'),
    para(en
      ? 'Someone entered your PIN on the Counter tablet to give money back. The money only goes back to the card the customer paid with.'
      : 'Alguien puso tu PIN en la tablet del Counter para devolver plata. La plata solo vuelve a la tarjeta con la que pagó el cliente.'),
    infoBlock(rows),
    para(en
      ? `If you don't recognize it, change the PIN in ${link(p.pinUrl, 'Dashboard → Counter')}.`
      : `Si no la reconoces, cambia el PIN en ${link(p.pinUrl, 'Panel → Counter')}.`),
  ];
  const html = ownerEmailShell({
    lang: en ? 'en' : 'es',
    subject,
    restaurantName: p.restaurantName,
    blocks,
    footer: `${en ? 'Refund notice from MENIUS for' : 'Aviso de devolución de MENIUS para'} <b class="ink" style="color:${T.ink};">${esc(p.restaurantName)}</b>.`,
  });
  return { subject, html };
}
