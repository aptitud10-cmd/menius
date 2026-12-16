/**
 * Email al dueño cuando cambia su cuenta de Stripe (#12 y #13 de las pruebas
 * de pagos): ya puede cobrar, Stripe necesita datos (cuáles, en palabras
 * simples) o Stripe no aprobó la cuenta. Mismo diseño que el aviso de pedido.
 */
import { esc } from './customer-email';
import { BODY, T, button, infoBlock, link, ownerEmailShell, pill } from './owner-order-email';
import { requirementLabels } from '@/lib/payments/connect-requirements';
import type { ConnectNoticeKind } from '@/lib/payments/connect-notice';

/**
 * Pago con tarjeta en la tienda al aprobarse la cuenta (#13):
 *   turned_on → MENIUS lo encendió ahora · on → ya estaba encendido
 *   off → el dueño lo tiene apagado · plan → su plan no incluye pagos en línea
 */
export type ConnectOnlineState = 'turned_on' | 'on' | 'off' | 'plan';

export interface ConnectEmailParams {
  kind: ConnectNoticeKind;
  restaurantName: string;
  /** Campos que pide Stripe (kind 'due'). */
  due?: string[];
  /** La cuenta sigue cobrando mientras Stripe espera los datos. */
  canCharge?: boolean;
  /** Fecha límite de Stripe (ISO). */
  deadline?: string | null;
  online?: ConnectOnlineState;
  /** /app/settings#pagos */
  settingsUrl: string;
  supportEmail: string;
  locale?: string | null;
  timezone?: string | null;
}

const RED = { bg: '#FEE4E2', fg: '#912018' };

function para(html: string): string {
  return `<p class="sub" style="margin:0;font-family:${BODY};font-size:15px;line-height:1.55;color:${T.sub};">${html}</p>`;
}

function title(text: string): string {
  return `<h1 class="ink" style="margin:0;font-family:${BODY};font-size:26px;line-height:1.15;font-weight:700;letter-spacing:-0.5px;color:${T.ink};">${esc(text)}</h1>`;
}

function dateLabel(iso: string, en: boolean, timezone?: string | null): string {
  const opts: Intl.DateTimeFormatOptions = en ? { month: 'long', day: 'numeric' } : { day: 'numeric', month: 'long' };
  try {
    return new Date(iso).toLocaleDateString(en ? 'en-US' : 'es', { ...opts, timeZone: timezone || undefined });
  } catch {
    return new Date(iso).toLocaleDateString(en ? 'en-US' : 'es', opts);
  }
}

export function buildConnectEmail(p: ConnectEmailParams): { subject: string; html: string } {
  const en = p.locale === 'en';
  const name = p.restaurantName;
  const settingsLink = en ? 'Settings → Payments' : 'Ajustes → Pagos';
  let subject: string;
  let blocks: string[];

  if (p.kind === 'active') {
    subject = en ? `${name}: you can now take card payments` : `${name}: ya puedes cobrar con tarjeta`;
    const online = p.online ?? 'on';
    const onlineLine = online === 'turned_on'
      ? (en
          ? `We turned on card payments in your store. If you'd rather take cash only, turn them off in <b>${settingsLink}</b>.`
          : `Encendimos el pago con tarjeta en tu tienda. Si prefieres solo efectivo, lo apagas en <b>${settingsLink}</b>.`)
      : online === 'off'
      ? (en
          ? `Card payments are off in your store. Turn them on in <b>${settingsLink}</b>.`
          : `El pago con tarjeta está apagado en tu tienda. Lo enciendes en <b>${settingsLink}</b>.`)
      : online === 'plan'
      ? (en
          ? 'Your current plan doesn\'t include online payments. Choose a plan in <b>Billing</b> to turn them on.'
          : 'Tu plan actual no incluye pagos en línea. Elige un plan en <b>Facturación</b> para encenderlos.')
      : (en
          ? 'Your customers can already pay by card when they order.'
          : 'Tus clientes ya pueden pagar con tarjeta al hacer su pedido.');
    blocks = [
      pill(en ? 'Ready to charge' : 'Listo para cobrar', T.paidBg, T.paidFg),
      title(en ? 'You can now take card payments' : 'Ya puedes cobrar con tarjeta'),
      para(en
        ? `Stripe approved the account for <b class="ink" style="color:${T.ink};">${esc(name)}</b>. Card payments go straight to your Stripe account, and Stripe deposits them in your bank.`
        : `Stripe aprobó la cuenta de <b class="ink" style="color:${T.ink};">${esc(name)}</b>. Lo que cobres con tarjeta llega a tu cuenta de Stripe y Stripe lo deposita en tu banco.`),
      infoBlock([{ k: en ? 'In your store' : 'En tu tienda', v: onlineLine }]),
      button(p.settingsUrl, en ? 'Open payment settings' : 'Abrir ajustes de pagos'),
    ];
  } else if (p.kind === 'due') {
    const when = p.deadline ? dateLabel(p.deadline, en, p.timezone) : null;
    subject = en
      ? `${name}: Stripe needs a few details${when ? ` by ${when}` : ''}`
      : `${name}: Stripe necesita unos datos${when ? ` antes del ${when}` : ''}`;
    const labels = requirementLabels(p.due ?? [], en);
    const intro = p.canCharge
      ? (en
          ? `Your Stripe account can take card payments, but Stripe needs this${when ? ` by <b>${esc(when)}</b>` : ' soon'}. If it isn't sent, Stripe will pause your card payments.`
          : `Tu cuenta de Stripe ya puede cobrar con tarjeta, pero Stripe necesita esto${when ? ` antes del <b>${esc(when)}</b>` : ' pronto'}. Si no lo envías, Stripe pausará tus cobros con tarjeta.`)
      : (en
          ? 'Before your store can take cards, Stripe needs this from you:'
          : 'Para que tu tienda cobre con tarjeta, Stripe necesita esto de ti:');
    const list = labels.map((l) => `• ${esc(l)}`).join('<br>');
    blocks = [
      pill(en ? 'Action needed' : 'Falta un dato', T.dueBg, T.dueFg),
      title(en ? 'Stripe needs a few details' : 'Stripe necesita unos datos'),
      para(intro),
      infoBlock([{ k: en ? 'What Stripe needs' : 'Lo que pide Stripe', v: list }]),
      // Primera vez que puede cobrar, con un dato pendiente: MENIUS encendió el pago (#13).
      p.online === 'turned_on'
        ? para(en
            ? `We turned on card payments in your store. If you'd rather take cash only, turn them off in <b>${settingsLink}</b>.`
            : `Encendimos el pago con tarjeta en tu tienda. Si prefieres solo efectivo, lo apagas en <b>${settingsLink}</b>.`)
        : '',
      button(p.settingsUrl, en ? 'Finish on Stripe' : 'Terminar en Stripe'),
      para(en
        ? `In <b>${settingsLink}</b>, tap <b>Continue on Stripe</b>. It takes a few minutes.`
        : `En <b>${settingsLink}</b> toca <b>Continuar en Stripe</b>. Toma unos minutos.`),
    ];
  } else {
    subject = en ? `${name}: Stripe didn't approve your account` : `${name}: Stripe no aprobó tu cuenta`;
    blocks = [
      pill(en ? 'Not approved' : 'No aprobada', RED.bg, RED.fg),
      title(en ? "Stripe didn't approve your account" : 'Stripe no aprobó tu cuenta'),
      para(en
        ? `Stripe didn't approve the account for <b class="ink" style="color:${T.ink};">${esc(name)}</b>, so your store can't take card payments. Cash orders keep working as usual.`
        : `Stripe no aprobó la cuenta de <b class="ink" style="color:${T.ink};">${esc(name)}</b>, así que tu tienda no puede cobrar con tarjeta. Los pedidos en efectivo siguen funcionando igual.`),
      para(en
        ? `Write to us at ${link(`mailto:${p.supportEmail}`, p.supportEmail)} and we'll review it with you.`
        : `Escríbenos a ${link(`mailto:${p.supportEmail}`, p.supportEmail)} y lo revisamos contigo.`),
      button(p.settingsUrl, en ? 'Open payment settings' : 'Abrir ajustes de pagos'),
    ];
  }

  const html = ownerEmailShell({
    lang: en ? 'en' : 'es',
    subject,
    restaurantName: name,
    blocks,
    footer: `${en ? 'Payments notice from MENIUS for' : 'Aviso de pagos de MENIUS para'} <b class="ink" style="color:${T.ink};">${esc(name)}</b>.`,
  });
  return { subject, html };
}
