import type { createAdminClient } from '@/lib/supabase/admin';
import {
  sendEmail,
  buildProActivatedEmail,
  buildSubscriptionCanceledEmail,
} from '@/lib/notifications/email';
import { trialChargeNotice } from '@/lib/billing/trial-charge';
import { createLogger } from '@/lib/logger';

type Db = ReturnType<typeof createAdminClient>;

const logger = createLogger('billing:subscription-emails');

/** Lo que había en `subscriptions` antes de aplicar el evento. */
export interface PrevSubscriptionRow {
  status: string | null;
  stripe_subscription_id: string | null;
  cancel_at: string | null;
}

export type SubscriptionEmail =
  | { kind: 'activated'; trialing: boolean; dateIso: string; priceId: string | null; key: string }
  | { kind: 'cancel_scheduled'; untilIso: string; key: string }
  | { kind: 'ended'; key: string };

/** Estados desde los que pasar a active NO es un alta (recupera un pago, ya era Pro). */
const NOT_A_NEW_PLAN = new Set(['active', 'past_due', 'unpaid']);

/**
 * Qué correo toca tras customer.subscription.created/updated. Se decide con la
 * fila ANTERIOR de la base, no con previous_attributes: un reintento del mismo
 * evento ya encuentra la fila actualizada y no vuelve a mandar.
 */
export function emailForSubscriptionChange(params: {
  prev: PrevSubscriptionRow | null;
  subId: string;
  status: string;
  priceId: string | null;
  periodEndIso: string | null;
  trialEndIso: string | null;
  cancelAtIso: string | null;
  hasPlan: boolean;
}): SubscriptionEmail | null {
  const { prev, subId, status, priceId, periodEndIso, trialEndIso, cancelAtIso, hasPlan } = params;
  if (!hasPlan) return null;

  if (status === 'active' || status === 'trialing') {
    // Canceló (queda hasta fin de periodo). Va antes que el alta: si las dos
    // cosas llegan juntas, lo último que hizo el dueño fue cancelar.
    const untilIso = cancelAtIso ?? periodEndIso;
    if (cancelAtIso && !prev?.cancel_at && untilIso) {
      return { kind: 'cancel_scheduled', untilIso, key: `sub-cancel:${subId}:${untilIso.slice(0, 10)}` };
    }
    if (cancelAtIso) return null;
  }

  if (status === 'active' && !NOT_A_NEW_PLAN.has(prev?.status ?? '') && periodEndIso) {
    return { kind: 'activated', trialing: false, dateIso: periodEndIso, priceId, key: `sub-active:${subId}` };
  }

  // Se suscribió durante la prueba: Stripe la deja en trialing y cobra al final.
  if (status === 'trialing' && prev?.stripe_subscription_id !== subId && trialEndIso) {
    return { kind: 'activated', trialing: true, dateIso: trialEndIso, priceId, key: `sub-trial:${subId}` };
  }

  return null;
}

/**
 * Tras customer.subscription.deleted. Solo si de verdad tenía el plan: si venía
 * de past_due, el aviso de "pasaste a Gratis" ya lo manda el cron de dunning.
 */
export function emailForSubscriptionDeleted(prevStatus: string | null, subId: string): SubscriptionEmail | null {
  if (prevStatus !== 'active' && prevStatus !== 'trialing') return null;
  return { kind: 'ended', key: `sub-ended:${subId}` };
}

function dateLabel(iso: string, en: boolean, timezone: string | null): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };
  const loc = en ? 'en-US' : 'es-MX';
  try {
    return new Date(iso).toLocaleDateString(loc, { ...opts, ...(timezone ? { timeZone: timezone } : {}) });
  } catch {
    return new Date(iso).toLocaleDateString(loc, opts);
  }
}

/**
 * Manda el correo al notification_email del restaurante, en su idioma. Nunca
 * lanza: un correo que falla no debe hacer que Stripe reintente el webhook.
 */
export async function sendSubscriptionEmail(
  db: Db,
  restaurantId: string,
  email: SubscriptionEmail,
): Promise<boolean> {
  try {
    const { data: rest } = await db
      .from('restaurants')
      .select('name, locale, notification_email, timezone')
      .eq('id', restaurantId)
      .maybeSingle();
    if (!rest?.notification_email) {
      logger.warn('Subscription email skipped: no notification_email', { restaurantId, kind: email.kind });
      return false;
    }
    const en = rest.locale === 'en';
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    const billingUrl = `${appUrl}/app/billing`;
    const name = rest.name as string;
    const tz = (rest.timezone as string | null) ?? null;

    let subject: string;
    let html: string;
    if (email.kind === 'activated') {
      const { amountLabel } = trialChargeNotice(email.dateIso, email.priceId, en, tz);
      const date = dateLabel(email.dateIso, en, tz);
      subject = email.trialing
        ? (en ? `You subscribed to Pro — ${name}` : `Te suscribiste a Pro — ${name}`)
        : (en ? `You're on Pro — ${name}` : `Ya eres Pro — ${name}`);
      html = buildProActivatedEmail({
        restaurantName: name, billingUrl, locale: rest.locale as string,
        amountLabel, dateLabel: date, trialing: email.trialing,
      });
    } else if (email.kind === 'cancel_scheduled') {
      subject = en ? `You canceled your subscription — ${name}` : `Cancelaste tu suscripción — ${name}`;
      html = buildSubscriptionCanceledEmail({
        restaurantName: name, billingUrl, locale: rest.locale as string,
        mode: 'scheduled', untilLabel: dateLabel(email.untilIso, en, tz),
      });
    } else {
      subject = en ? `Your Pro subscription ended — ${name}` : `Tu suscripción a Pro terminó — ${name}`;
      html = buildSubscriptionCanceledEmail({
        restaurantName: name, billingUrl, locale: rest.locale as string, mode: 'ended',
      });
    }

    const ok = await sendEmail({
      to: rest.notification_email as string,
      subject,
      html,
      tags: [{ name: 'category', value: `subscription_${email.kind}` }],
      idempotencyKey: email.key,
    });
    if (!ok) logger.error('Subscription email failed to send', { restaurantId, kind: email.kind });
    return ok;
  } catch (err) {
    logger.error('Subscription email error', {
      restaurantId,
      kind: email.kind,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}
