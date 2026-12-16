import type Stripe from 'stripe';
import { isConnectAccountReady, isDirectChargeAccount, summarizeConnectAccount } from './connect-account';
import { dueFields, requirementLabels } from './connect-requirements';

/**
 * ¿Hay que avisarle al dueño por email que cambió su cuenta de Stripe? (#12)
 *
 * restaurants.stripe_connect_notified guarda lo último que se le dijo:
 *   'active'            → "ya puedes cobrar"
 *   'due:<campos>'      → "Stripe necesita: …" (campos separados por espacio)
 *   'due+:<campos>'     → lo mismo, pero la cuenta seguía cobrando (Stripe da plazo)
 *   'review'            → Stripe verificando (sin email: no hay nada que hacer)
 *   'rejected'          → "Stripe no aprobó tu cuenta"
 * Stripe manda varios account.updated seguidos con el mismo estado: sin esto
 * el dueño recibiría el mismo email cada vez.
 */
export type ConnectNoticeKind = 'active' | 'due' | 'rejected';

export interface ConnectNoticeDecision {
  /** Valor nuevo para stripe_connect_notified; null = no tocarlo. */
  key: string | null;
  /** Email a mandar; null = ninguno. */
  send: ConnectNoticeKind | null;
  /** Campos que pide Stripe (solo con send 'due'). */
  due: string[];
  /** ¿La cuenta cobra con tarjeta ahora mismo? (con 'due': Stripe da plazo). */
  canCharge: boolean;
  /** Fecha límite de Stripe (ISO) para los datos pendientes. */
  deadline: string | null;
}

type AccountForNotice = Pick<
  Stripe.Account,
  'charges_enabled' | 'payouts_enabled' | 'details_submitted' | 'requirements' | 'capabilities' | 'controller'
>;

/** Campos de un aviso 'due:…' o 'due+:…' anterior. */
function prevDueFields(prev: string | null): string[] {
  const m = prev?.match(/^due\+?:(.*)$/);
  return m ? m[1].split(' ').filter(Boolean) : [];
}

export function decideConnectNotice(account: AccountForNotice, prev: string | null): ConnectNoticeDecision {
  const canCharge = isConnectAccountReady(account);
  const none: ConnectNoticeDecision = { key: null, send: null, due: [], canCharge, deadline: null };
  // Express del modelo viejo: no cobra directo, el dueño conecta otra.
  if (!isDirectChargeAccount(account)) return none;

  const summary = summarizeConnectAccount(account);
  const due = dueFields(account.requirements);
  const pick = (key: string, send: ConnectNoticeKind | null): ConnectNoticeDecision =>
    ({ key: key === prev ? null : key, send, due: send === 'due' ? due : [], canCharge, deadline: summary.requirements_deadline });

  if (summary.state === 'rejected') return pick('rejected', prev === 'rejected' ? null : 'rejected');

  // Mientras el dueño está llenando el formulario de Stripe (details_submitted
  // false) la lista cambia a cada paso: no se le escribe. El email sale cuando
  // ya envió todo y Stripe pide algo más (identificación, SSN completo…).
  if (account.details_submitted && due.length > 0) {
    const before = new Set(prevDueFields(prev));
    // Solo si pide algo NUEVO: cuando la lista se achica (ya envió una parte)
    // no hace falta otro email.
    return pick(`${canCharge ? 'due+' : 'due'}:${due.join(' ')}`, due.some((f) => !before.has(f)) ? 'due' : null);
  }

  if (summary.state === 'active') {
    // Venía cobrando con un dato pendiente y ya lo mandó: nunca dejó de
    // cobrar, así que un "ya puedes cobrar" sobraría. Se anota sin email.
    const silent = prev === 'active' || !!prev?.startsWith('due+:');
    return pick('active', silent ? null : 'active');
  }
  if (summary.state === 'in_review' && account.details_submitted) return pick('review', null);
  return none;
}

/**
 * Estado de Stripe para el chat asesor (#15), desde lo guardado en la fila del
 * restaurante: no se llama a Stripe en cada mensaje del chat.
 */
export function connectStatusForAdvisor(
  r: { stripe_account_id?: unknown; stripe_onboarding_complete?: unknown; stripe_connect_notified?: unknown; country_code?: unknown; currency?: unknown } | null | undefined,
  en: boolean,
): string {
  if (String(r?.country_code ?? '').toUpperCase() === 'CO' || String(r?.currency ?? '').toUpperCase() === 'COP') {
    return en ? 'not used (Colombia takes cards through Wompi)' : 'no aplica (Colombia cobra con Wompi)';
  }
  if (!r?.stripe_account_id) {
    return en
      ? 'not connected — to take cards: Settings > Payments > connect Stripe'
      : 'no conectado — para cobrar con tarjeta: Ajustes > Pagos > conectar Stripe';
  }
  const ready = r.stripe_onboarding_complete === true;
  const notified = typeof r.stripe_connect_notified === 'string' ? r.stripe_connect_notified : null;
  const where = en ? 'Settings > Payments > Continue on Stripe' : 'Ajustes > Pagos > Continuar en Stripe';
  if (notified === 'rejected') {
    return en
      ? 'Stripe did not approve the account; card payments are off. Next step: write to MENIUS support'
      : 'Stripe no aprobó la cuenta; el cobro con tarjeta está apagado. Siguiente paso: escribir a soporte de MENIUS';
  }
  const pending = prevDueFields(notified);
  if (pending.length > 0) {
    const needs = requirementLabels(pending, en).join(', ');
    return ready
      ? (en
          ? `connected and taking cards, but Stripe needs: ${needs}. If not sent before Stripe's deadline, card payments pause. Where: ${where}`
          : `conectado y cobrando, pero Stripe necesita: ${needs}. Si no lo envía antes del plazo de Stripe, se pausan los cobros con tarjeta. Dónde: ${where}`)
      : (en
          ? `connected but not ready yet. Stripe needs: ${needs}. Where: ${where}`
          : `conectado pero todavía no cobra. Stripe necesita: ${needs}. Dónde: ${where}`);
  }
  if (ready) return en ? 'connected and ready to take cards' : 'conectado y listo para cobrar con tarjeta';
  return en
    ? 'connected but not ready yet (Stripe form unfinished or Stripe reviewing). The exact status is in Settings > Payments'
    : 'conectado pero todavía no cobra (formulario de Stripe sin terminar o Stripe revisando). El estado exacto está en Ajustes > Pagos';
}
