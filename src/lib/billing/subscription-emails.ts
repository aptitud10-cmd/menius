import type { createAdminClient } from '@/lib/supabase/admin';
import {
  sendEmail,
  buildProActivatedEmail,
  buildSubscriptionCanceledEmail,
} from '@/lib/notifications/email';
import { trialChargeNotice } from '@/lib/billing/trial-charge';
import { emailAdmins } from '@/lib/payments/admin-alerts';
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

// ---------- Aviso a MENIUS (ADMIN_EMAIL) ----------

export type AdminSubscriptionAlert = SubscriptionEmail | { kind: 'payment_failed'; key: string };

/** Las fechas del aviso interno van en la hora de MENIUS (Nueva York). */
const ADMIN_TZ = 'America/New_York';

/** Contenido del aviso interno. Puro, para poder probarlo. */
export function buildAdminSubscriptionAlert(p: {
  alert: AdminSubscriptionAlert;
  restaurantName: string;
  slug: string | null;
  ownerEmail: string | null;
  subId: string;
}): { subject: string; title: string; intro: string; rows: [string, string][]; accent: string } {
  const { alert, restaurantName: name } = p;
  const rows: [string, string][] = [
    ['Restaurante', name],
    ...(p.slug ? [['Tienda', `menius.app/${p.slug}`] as [string, string]] : []),
    ...(p.ownerEmail ? [['Correo del dueño', p.ownerEmail] as [string, string]] : []),
  ];
  const green = '#15803d';
  const red = '#b91c1c';
  const amber = '#b45309';
  let out: { subject: string; title: string; intro: string; accent: string };

  if (alert.kind === 'activated') {
    const { amountLabel } = trialChargeNotice(alert.dateIso, alert.priceId, false, ADMIN_TZ);
    const date = dateLabel(alert.dateIso, false, ADMIN_TZ);
    if (alert.trialing) {
      rows.push(['Plan', `Pro, ${amountLabel}`], ['Primer cobro', date]);
      out = {
        subject: `Se suscribió a Pro en la prueba — ${name}`,
        title: 'Se suscribió a Pro',
        intro: `${name} se suscribió durante la prueba. Todavía no se le cobró: el primer cobro es el ${date}.`,
        accent: green,
      };
    } else {
      rows.push(['Plan', `Pro, ${amountLabel}`], ['Próximo cobro', date]);
      out = {
        subject: `Nueva suscripción Pro — ${name} (${amountLabel})`,
        title: 'Nueva suscripción Pro',
        intro: `${name} pagó Pro.`,
        accent: green,
      };
    }
  } else if (alert.kind === 'cancel_scheduled') {
    const date = dateLabel(alert.untilIso, false, ADMIN_TZ);
    rows.push(['Sigue con Pro hasta', date]);
    out = {
      subject: `Canceló Pro — ${name} (sigue hasta el ${date})`,
      title: 'Canceló Pro',
      intro: `${name} canceló su suscripción. Sigue con Pro hasta el ${date} y después pasa al plan Gratis, salvo que la reactive.`,
      accent: amber,
    };
  } else if (alert.kind === 'ended') {
    out = {
      subject: `Terminó la suscripción Pro — ${name}`,
      title: 'Terminó la suscripción Pro',
      intro: `La suscripción de ${name} terminó. Ya está en el plan Gratis.`,
      accent: red,
    };
  } else {
    out = {
      subject: `Pago fallido — ${name}`,
      title: 'Pago fallido de la suscripción',
      intro: `No se pudo cobrar la suscripción de ${name}. Stripe reintenta el cobro y el restaurante recibe los avisos de pago pendiente.`,
      accent: red,
    };
  }
  rows.push(['Suscripción (Stripe)', p.subId]);
  return { ...out, rows };
}

/**
 * Avisa por correo a ADMIN_EMAIL (además de Telegram). Nunca lanza.
 * La clave lleva prefijo propio: Resend rechaza una misma clave con otro contenido.
 */
export async function notifyAdminsOfSubscription(
  db: Db,
  restaurantId: string,
  subId: string,
  alert: AdminSubscriptionAlert,
): Promise<void> {
  try {
    const { data: rest } = await db
      .from('restaurants')
      .select('name, slug, notification_email')
      .eq('id', restaurantId)
      .maybeSingle();
    const content = buildAdminSubscriptionAlert({
      alert,
      restaurantName: (rest?.name as string | undefined) ?? restaurantId,
      slug: (rest?.slug as string | null | undefined) ?? null,
      ownerEmail: (rest?.notification_email as string | null | undefined) ?? null,
      subId,
    });
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    await emailAdmins({
      ...content,
      link: { href: `${appUrl}/admin/restaurant?id=${restaurantId}`, label: 'Ver en el admin' },
      idempotencyKey: `admin:${alert.key}`,
      category: `admin_subscription_${alert.kind}`,
    });
  } catch (err) {
    logger.error('Admin subscription alert error', {
      restaurantId,
      kind: alert.kind,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
