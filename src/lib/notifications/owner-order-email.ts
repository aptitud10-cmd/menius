/**
 * Email al DUEÑO por cada pedido: "Nuevo pedido" (efectivo / pagar al recoger)
 * y "Pago confirmado" (online). Mismo lenguaje que los emails al cliente
 * (customer-email.ts): Inter, tarjeta clara, número corto "#002", verde MENIUS
 * para lo que se toca, sin emojis. Lo primero que ve el dueño: si ya está
 * pagado o si hay que cobrarlo (#6 de las pruebas de pagos).
 */
import type { OrderEmailItem } from './email';
import { esc, fmtClock, prettyPhone, scheduledLabel, shortOrderNumber, type CustomerEmailCtx } from './customer-email';
import { formatPrice } from '@/lib/utils';

export const T = {
  bg: '#F2F4F3', card: '#FFFFFE', ink: '#0E1412', sub: '#55605C', line: '#E1E6E3',
  btn: '#05C8A7', btnFg: '#04241E', link: '#047A67', soft: '#F6F8F7',
  paidBg: '#DDF7F1', paidFg: '#04594B', dueBg: '#FEF0C7', dueFg: '#93370D', note: '#B54708',
};
export const BODY = "Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export interface OwnerOrderEmailParams {
  orderNumber: string;
  restaurantName: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  orderType: string;
  deliveryAddress?: string | null;
  /** Total ya formateado ("$38.87"). */
  total: string;
  items: OrderEmailItem[];
  dashboardUrl: string;
  notes?: string | null;
  tableNumber?: string | null;
  /** ISO time of a scheduled order (null/undefined = as soon as possible). */
  scheduledFor?: string | null;
  /** true = cobrado online; false = el restaurante lo cobra (efectivo, al recoger, en la mesa). */
  paid: boolean;
  /**
   * Lo que va entre los productos y el total (descuento, envío, impuesto,
   * propina): sin esto, un delivery de $3.49 decía "Total $8.49" sin explicar.
   */
  charges?: { k: string; v: string }[];
  locale?: string;
  /** Zona del restaurante: el servidor corre en UTC. */
  timezone?: string;
}

export interface OwnerOrderEmail {
  subject: string;
  html: string;
}

function typeLabel(orderType: string, en: boolean): string {
  if (orderType === 'delivery') return 'Delivery';
  if (orderType === 'dine_in') return en ? 'Dine-in' : 'En mesa';
  return en ? 'Pickup' : 'Para recoger';
}

export function pill(text: string, bg: string, fg: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${bg};color:${fg};border-radius:999px;padding:5px 10px;font-family:${BODY};font-size:12px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">${esc(text)}</td></tr></table>`;
}

function itemsBlock(items: OrderEmailItem[]): string {
  if (!items.length) return '';
  const rows = items.map((i) => {
    const detail = [i.variant, ...(i.modifiers ?? []), ...(i.extras ?? []).map((e) => `+ ${e}`)].filter(Boolean).join(' · ');
    return `<tr>
<td class="sub" valign="top" style="width:30px;padding:5px 0;font-family:${BODY};font-size:14px;color:${T.sub};">${Number(i.qty) || 1}×</td>
<td class="ink" valign="top" style="padding:5px 8px 5px 0;font-family:${BODY};font-size:14px;color:${T.ink};">${esc(i.name)}${detail ? `<br><span class="sub" style="font-size:12.5px;color:${T.sub};">${esc(detail)}</span>` : ''}${i.notes ? `<br><span style="font-size:12.5px;font-style:italic;color:${T.note};">"${esc(i.notes)}"</span>` : ''}</td>
<td class="ink" valign="top" align="right" style="padding:5px 0;font-family:${BODY};font-size:14px;color:${T.ink};white-space:nowrap;">${esc(i.price)}</td>
</tr>`;
  }).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="line" style="border-top:1px solid ${T.line};"><tr><td style="padding-top:10px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr></table>`;
}

function totalBlock(total: string, charges: { k: string; v: string }[]): string {
  const line = (k: string, v: string) => `<tr><td class="sub" style="padding:2px 0;font-family:${BODY};font-size:14px;color:${T.sub};">${esc(k)}</td><td class="sub" align="right" style="padding:2px 0;font-family:${BODY};font-size:14px;color:${T.sub};white-space:nowrap;">${esc(v)}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="line" style="border-top:1px solid ${T.line};"><tr><td style="padding-top:10px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${charges.map((c) => line(c.k, c.v)).join('')}
<tr><td class="ink" style="padding-top:${charges.length ? 6 : 0}px;font-family:${BODY};font-size:17px;font-weight:800;color:${T.ink};">Total</td>
<td class="ink" align="right" style="padding-top:${charges.length ? 6 : 0}px;font-family:${BODY};font-size:17px;font-weight:800;color:${T.ink};white-space:nowrap;">${esc(total)}</td></tr>
</table></td></tr></table>`;
}

/**
 * Renglones entre productos y total, desde el mismo contexto que el recibo del
 * cliente (customer-email-data): mismos números, en el idioma del dueño.
 */
export function ownerChargeLines(ctx: CustomerEmailCtx, en: boolean): { k: string; v: string }[] {
  const m = (n: number) => formatPrice(Number(n) || 0, ctx.currency);
  const out: { k: string; v: string }[] = [];
  const subtotal = ctx.items.reduce((s, i) => s + (Number(i.lineTotal) || 0), 0);
  if (ctx.discount > 0 || ctx.deliveryFee > 0 || ctx.tax > 0 || ctx.tip > 0) out.push({ k: 'Subtotal', v: m(subtotal) });
  if (ctx.discount > 0) out.push({ k: en ? 'Discount' : 'Descuento', v: `−${m(ctx.discount)}` });
  if (ctx.deliveryFee > 0) out.push({ k: en ? 'Delivery fee' : 'Envío', v: m(ctx.deliveryFee) });
  if (ctx.tax > 0) {
    const label = ctx.taxLabel || (en ? 'Tax' : 'Impuesto');
    out.push({ k: ctx.taxIncluded ? `${label} ${en ? 'included' : 'incluido'}` : label, v: m(ctx.tax) });
  }
  if (ctx.tip > 0) {
    const k = ctx.orderType === 'delivery' ? (en ? 'Driver tip' : 'Propina del repartidor')
      : ctx.orderType === 'pickup' ? (en ? 'Staff tip' : 'Propina del equipo') : (en ? 'Tip' : 'Propina');
    out.push({ k, v: m(ctx.tip) });
  }
  return out;
}

export function infoBlock(rows: { k: string; v: string }[]): string {
  const inner = rows.map((r, idx) => `<div class="sub" style="font-family:${BODY};font-size:11.5px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${T.sub};${idx > 0 ? 'padding-top:8px;' : ''}">${r.k}</div><div class="ink" style="font-family:${BODY};font-size:14px;line-height:1.5;color:${T.ink};">${r.v}</div>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="soft" style="background:${T.soft};border-radius:14px;padding:12px 14px;">${inner}</td></tr></table>`;
}

export function button(href: string, text: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:12px;background:${T.btn};"><a href="${esc(href)}" style="display:block;padding:14px 16px;background:${T.btn};border-radius:12px;font-family:${BODY};font-size:16px;font-weight:700;color:${T.btnFg};text-decoration:none;text-align:center;">${esc(text)}</a></td></tr></table>`;
}

export function link(href: string, text: string): string {
  return `<a href="${esc(href)}" class="lnk" style="font-family:${BODY};color:${T.link};font-weight:600;text-decoration:none;">${esc(text)}</a>`;
}

export function buildOwnerOrderEmail(p: OwnerOrderEmailParams): OwnerOrderEmail {
  const en = p.locale === 'en';
  const n = shortOrderNumber(p.orderNumber);
  const name = (p.customerName || '').trim() || (en ? 'Customer' : 'Cliente');
  const type = typeLabel(p.orderType, en);

  const subject = p.paid
    ? (en ? `Payment confirmed — order #${n} — ${p.total}` : `Pago confirmado — pedido #${n} — ${p.total}`)
    : (en ? `New order #${n} — ${name} — ${p.total}` : `Nuevo pedido #${n} — ${name} — ${p.total}`);

  const scheduled = p.scheduledFor ? scheduledLabel(p.scheduledFor, p.locale ?? 'es', p.timezone) : null;
  const at = fmtClock(Date.now(), p.locale ?? 'es', p.timezone);

  const status = p.paid
    ? pill(en ? 'Paid online' : 'Pagado en línea', T.paidBg, T.paidFg)
    : pill(en ? `To collect · ${p.total}` : `Por cobrar · ${p.total}`, T.dueBg, T.dueFg);

  const info: { k: string; v: string }[] = [{ k: en ? 'Customer' : 'Cliente', v: esc(name) }];
  if (p.customerPhone) info.push({ k: en ? 'Phone' : 'Teléfono', v: link(`tel:${p.customerPhone.replace(/[^\d+]/g, '')}`, prettyPhone(p.customerPhone)) });
  if (p.customerEmail) info.push({ k: 'Email', v: esc(p.customerEmail) });
  if (p.orderType === 'delivery' && p.deliveryAddress) info.push({ k: en ? 'Deliver to' : 'Entregar en', v: esc(p.deliveryAddress) });
  if (p.tableNumber) info.push({ k: en ? 'Table' : 'Mesa', v: esc(p.tableNumber) });
  if (p.notes) info.push({ k: en ? 'Notes' : 'Notas', v: `<span style="font-style:italic;color:${T.note};">"${esc(p.notes)}"</span>` });

  const blocks = [
    status,
    `<h1 class="ink" style="margin:0;font-family:${BODY};font-size:26px;line-height:1.15;font-weight:700;letter-spacing:-0.5px;color:${T.ink};">${en ? 'New order' : 'Nuevo pedido'} #${esc(n)}</h1><div style="height:6px;line-height:6px;">&nbsp;</div><p class="sub" style="margin:0;font-family:${BODY};font-size:15px;line-height:1.5;color:${T.sub};">${esc(name)} · ${esc(type)} · ${esc(at)}</p>`,
    scheduled ? infoBlock([{ k: en ? 'Scheduled for' : 'Programado para', v: `<b style="color:${T.note};">${esc(scheduled)}</b>` }]) : '',
    button(p.dashboardUrl, en ? 'Open orders' : 'Abrir pedidos'),
    itemsBlock(p.items),
    totalBlock(p.total, p.charges ?? []),
    infoBlock(info),
  ].filter(Boolean);

  const html = ownerEmailShell({
    lang: en ? 'en' : 'es',
    subject,
    restaurantName: p.restaurantName,
    blocks,
    footer: `${en ? 'Order alert from MENIUS for' : 'Aviso de pedido de MENIUS para'} <b class="ink" style="color:${T.ink};">${esc(p.restaurantName)}</b>.`,
  });
  return { subject, html };
}

/**
 * Marco de los emails al dueño (pedido, estado de Stripe): tarjeta clara con
 * el nombre del restaurante arriba, bloques apilados y un pie; modo oscuro.
 */
export function ownerEmailShell(o: {
  lang: 'es' | 'en';
  subject: string;
  restaurantName: string;
  /** HTML de cada bloque, en orden; los vacíos se saltan. */
  blocks: string[];
  /** HTML del pie (ya escapado). */
  footer: string;
}): string {
  const stack = o.blocks.filter(Boolean).map((b, i) => `<tr><td style="padding:${i === 0 ? 0 : 16}px 0 0;">${b}</td></tr>`).join('');
  return `<!DOCTYPE html>
<html lang="${o.lang}" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(o.subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
body{margin:0;padding:0;-webkit-text-size-adjust:100%}
a{text-decoration:none}
@media (prefers-color-scheme: dark){
  .bg{background:#0B0F0E !important}
  .card{background:#161B19 !important}
  .ink{color:#F1F4F2 !important}
  .sub{color:#A3ADA9 !important}
  .line{border-color:#2A322F !important}
  .soft{background:#1D2421 !important}
  .lnk{color:#5BE3C9 !important}
}
[data-ogsc] .ink{color:#F1F4F2 !important}
[data-ogsc] .sub{color:#A3ADA9 !important}
[data-ogsc] .lnk{color:#5BE3C9 !important}
[data-ogsb] .bg{background:#0B0F0E !important}
[data-ogsb] .card{background:#161B19 !important}
[data-ogsb] .soft{background:#1D2421 !important}
</style>
</head>
<body class="bg" style="margin:0;padding:0;background:${T.bg};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="bg" style="background:${T.bg};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
<tr><td class="card" style="background:${T.card};border-radius:18px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="ink" style="padding:18px 20px 0;font-family:${BODY};font-size:16px;font-weight:700;letter-spacing:-0.2px;color:${T.ink};">${esc(o.restaurantName)}</td></tr>
<tr><td style="padding:18px 20px 22px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${stack}</table></td></tr>
<tr><td class="line" style="border-top:1px solid ${T.line};padding:16px 20px 18px;font-family:${BODY};font-size:12.5px;line-height:1.55;color:${T.sub};"><span class="sub">${o.footer}</span></td></tr>
</table>
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}
