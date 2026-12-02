/**
 * Email "Así fue ayer" (resumen de la mañana del dueño). Pensado para leerse en
 * el celular con el café: primero la plata y la nota, después lo que se perdió,
 * al final el detalle. Tablas y estilos en línea (Gmail, Outlook, Apple Mail).
 */
import type { MorningFacts } from '@/lib/reports/morning-report';

function esc(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = '#111111';
const SUB = '#5f5d58';
const LINE = '#e7e4de';
const RED = '#b42318';
const GREEN = '#067647';

function money(n: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-MX', { style: 'currency', currency }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

function hour(h: number, en: boolean): string {
  if (en) return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
  return `${h}:00`;
}

/** "Monday, Nov 30" / "lunes 30 de nov." */
export function dayLabel(date: string, en: boolean): string {
  const d = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat(en ? 'en-US' : 'es-MX', {
    weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC',
  }).format(d);
}

function row(label: string, value: string, color = INK): string {
  return `<tr>
    <td width="68%" style="padding:10px 12px 10px 0;border-bottom:1px solid ${LINE};font:15px/1.4 ${FONT};color:${SUB};">${label}</td>
    <td align="right" style="padding:10px 0;border-bottom:1px solid ${LINE};font:600 15px/1.4 ${FONT};color:${color};white-space:nowrap;">${value}</td>
  </tr>`;
}

function section(title: string, body: string): string {
  return `<tr><td style="padding:28px 28px 0;">
    <p style="margin:0 0 4px;font:700 12px/1.4 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${SUB};">${title}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${body}</table>
  </td></tr>`;
}

export function buildMorningReportEmail(p: {
  restaurantName: string;
  facts: MorningFacts;
  note: string | null;
  currency: string;
  locale: string;
  dashboardUrl: string;
  settingsUrl: string;
}): { subject: string; html: string } {
  const { facts: f, currency, locale } = p;
  const en = locale === 'en';
  const m = (n: number) => money(n, currency, locale);
  const name = esc(p.restaurantName);
  const day = dayLabel(f.date, en);

  // ── Comparación con el mismo día de la semana pasada ──
  let vs = '';
  if (f.lastWeek && f.lastWeek.salesPct !== null) {
    const up = f.lastWeek.salesPct >= 0;
    const pct = `${up ? '▲' : '▼'} ${Math.abs(f.lastWeek.salesPct)}%`;
    const weekday = new Intl.DateTimeFormat(en ? 'en-US' : 'es-MX', { weekday: 'long', timeZone: 'UTC' })
      .format(new Date(`${f.date}T12:00:00Z`));
    vs = `<span style="color:${up ? GREEN : RED};font-weight:700;">${pct}</span> ${en ? `vs last ${weekday} (${m(f.lastWeek.sales)})` : `vs el ${weekday} pasado (${m(f.lastWeek.sales)})`}`;
  }

  // ── Lo que se perdió (solo si hubo algo) ──
  const lost: string[] = [];
  if (f.notAccepted.count) {
    const at = f.notAccepted.hours.map((h) => hour(h, en)).join(', ');
    lost.push(row(
      en ? (f.notAccepted.count === 1 ? `1 order nobody accepted — cancelled automatically (${at})` : `${f.notAccepted.count} orders nobody accepted — cancelled automatically (${at})`)
         : f.notAccepted.count === 1 ? `1 pedido que nadie aceptó — se canceló solo (${at})` : `${f.notAccepted.count} pedidos que nadie aceptó — se cancelaron solos (${at})`,
      `−${m(f.notAccepted.amount)}`, RED,
    ));
  }
  if (f.acceptSlow) lost.push(row(en ? 'Accepted after more than 10 min' : 'Aceptados después de 10 min', String(f.acceptSlow), RED));
  if (f.deliveryFailed) lost.push(row(en ? 'Failed deliveries' : 'Entregas fallidas', String(f.deliveryFailed), RED));
  if (f.incidents) lost.push(row(en ? 'Orders with a reported problem' : 'Pedidos con un problema reportado', String(f.incidents), RED));
  if (f.cancelled) lost.push(row(en ? 'Other cancelled orders' : 'Otros pedidos cancelados', String(f.cancelled)));

  const types = [
    f.byType.pickup ? `${f.byType.pickup} ${en ? 'pickup' : 'para llevar'}` : '',
    f.byType.delivery ? `${f.byType.delivery} delivery` : '',
    f.byType.dineIn ? `${f.byType.dineIn} ${en ? 'dine-in' : 'en el local'}` : '',
  ].filter(Boolean).join(' · ');

  const detail = [
    row(en ? 'Orders' : 'Pedidos', `${f.orders}${types ? `<br><span style="font-weight:400;font-size:13px;color:${SUB};">${types}</span>` : ''}`),
    row(en ? 'Average ticket' : 'Ticket promedio', m(f.avgTicket)),
    f.tips ? row(en ? 'Tips' : 'Propinas', m(f.tips)) : '',
    f.peak ? row(en ? 'Busiest hour' : 'Hora con más pedidos', `${hour(f.peak.hour, en)} · ${f.peak.orders}`) : '',
    f.acceptAvgMin !== null ? row(en ? 'Average time to accept' : 'Tiempo promedio para aceptar', `${f.acceptAvgMin} min`) : '',
    row(en ? 'New / returning customers' : 'Clientes nuevos / que repiten', `${f.newCustomers} / ${f.returningCustomers}`),
  ].join('');

  const top = f.top.map((t, i) => row(`${i + 1}. ${esc(t.name)}`, `× ${t.qty}`)).join('');

  const subject = en
    ? `Yesterday at ${p.restaurantName}: ${m(f.sales)} · ${f.orders} orders${f.notAccepted.count ? ` · ${f.notAccepted.count} lost` : ''}`
    : `Ayer en ${p.restaurantName}: ${m(f.sales)} · ${f.orders} pedidos${f.notAccepted.count ? ` · ${f.notAccepted.count} ${f.notAccepted.count === 1 ? 'perdido' : 'perdidos'}` : ''}`;

  const html = `<!DOCTYPE html>
<html lang="${en ? 'en' : 'es'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f2ee;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(p.note ?? (en ? `${m(f.sales)} in ${f.orders} orders` : `${m(f.sales)} en ${f.orders} pedidos`))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f2ee;">
<tr><td align="center" style="padding:24px 12px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border-radius:16px;">

  <tr><td style="padding:28px 28px 0;">
    <p style="margin:0;font:600 13px/1.4 ${FONT};color:${SUB};">${name} · ${esc(day)}</p>
    <p style="margin:14px 0 0;font:700 12px/1.4 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${SUB};">${en ? 'Yesterday’s sales' : 'Ventas de ayer'}</p>
    <p style="margin:2px 0 0;font:800 44px/1.1 ${FONT};letter-spacing:-.03em;color:${INK};">${m(f.sales)}</p>
    ${vs ? `<p style="margin:8px 0 0;font:14px/1.4 ${FONT};color:${SUB};">${vs}</p>` : ''}
  </td></tr>

  ${p.note ? `<tr><td style="padding:22px 28px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="background:#f7f5f1;border-left:3px solid ${INK};border-radius:4px 10px 10px 4px;padding:14px 16px;">
        <p style="margin:0 0 4px;font:700 11px/1.4 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:${SUB};">${en ? 'What stood out' : 'Lo que se destaca'}</p>
        <p style="margin:0;font:16px/1.5 ${FONT};color:${INK};">${esc(p.note)}</p>
      </td>
    </tr></table>
  </td></tr>` : ''}

  ${lost.length ? section(en ? 'Needs attention' : 'Para revisar', lost.join('')) : ''}
  ${section(en ? 'The day' : 'El día', detail)}
  ${top ? section(en ? 'Best sellers' : 'Lo más vendido', top) : ''}

  <tr><td style="padding:28px;">
    <a href="${esc(p.dashboardUrl)}" style="display:inline-block;background:${INK};color:#ffffff;text-decoration:none;font:700 15px/1 ${FONT};padding:14px 22px;border-radius:10px;">${en ? 'Open the dashboard' : 'Abrir el panel'}</a>
  </td></tr>
</table>
<p style="margin:16px 0 0;font:12px/1.6 ${FONT};color:#8a877f;max-width:560px;">
  ${en ? 'Numbers come from your orders in MENIUS. The note is written by AI using only those numbers.' : 'Los números salen de tus pedidos en MENIUS. La nota la escribe una IA usando solo esos números.'}<br>
  <a href="${esc(p.settingsUrl)}" style="color:#8a877f;">${en ? 'Stop these emails' : 'Dejar de recibir estos emails'}</a>
</p>
</td></tr></table>
</body></html>`;

  return { subject, html };
}
