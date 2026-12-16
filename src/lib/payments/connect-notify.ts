import { createHash } from 'node:crypto';
import type Stripe from 'stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendEmail } from '@/lib/notifications/email';
import { buildConnectEmail, type ConnectOnlineState } from '@/lib/notifications/connect-email';
import { decideConnectNotice } from './connect-notice';
import { onlinePaymentsAllowedByPlan } from './online-ready';
import { revalidatePublicMenu } from '@/lib/revalidate-public-menu';
import { supportEmail } from '@/lib/support-contact';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';

const logger = createLogger('connect-notify');

/**
 * Se pone una sola vez: MENIUS enciende el pago en línea solo la primera vez
 * que Stripe aprueba. La migración 20261216b se lo pone a las cuentas que ya
 * cobraban, para no encenderle tarjetas a quien las apagó a propósito.
 */
export const ONLINE_AUTO_TAG = 'stripe_online_auto';

type Account = Parameters<typeof decideConnectNotice>[0];

export interface ConnectNotifyResult {
  /** Estado del pago en línea si se evaluó (solo cuando la cuenta pasó a cobrar). */
  online?: ConnectOnlineState;
}

/**
 * Avisa al dueño por email si su cuenta de Stripe cambió de estado (#12) y, la
 * primera vez que puede cobrar, enciende el pago en línea en su tienda si el
 * plan lo permite (#13). Lo llaman el webhook de Connect (account.updated) y
 * /api/connect/status (al abrir Ajustes); el compare-and-set de abajo hace que
 * entre los dos el aviso salga una sola vez.
 *
 * Costo aceptado: el aviso se anota ANTES de mandar el email. Si no hay email
 * del dueño o Resend falla, ese aviso no se repite (queda en el log/Sentry).
 */
export async function notifyConnectChange(
  stripeAccountId: string,
  account: Account | Stripe.Account,
  /** Id del evento de Stripe, para la llave de idempotencia de Resend. */
  eventId?: string,
): Promise<ConnectNotifyResult> {
  const db = createAdminClient();
  const { data: r, error } = await db
    .from('restaurants')
    .select('id, name, slug, locale, timezone, country_code, currency, notification_email, payment_methods_enabled, tags, stripe_connect_notified')
    .eq('stripe_account_id', stripeAccountId)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`restaurant read failed: ${error.message}`);
  if (!r) return {};

  const prev = (r.stripe_connect_notified as string | null) ?? null;
  const d = decideConnectNotice(account, prev);
  if (d.key === null) return {};

  // Se anota solo si nadie lo cambió (Stripe puede entregar dos eventos a la
  // vez, o el dueño abrir Ajustes en el mismo segundo): PostgREST hace un solo
  // UPDATE … WHERE col = prev RETURNING id, así que un aviso no sale dos veces.
  const claim = db.from('restaurants').update({ stripe_connect_notified: d.key }).eq('id', r.id);
  const { data: claimed, error: claimErr } = await (prev === null
    ? claim.is('stripe_connect_notified', null)
    : claim.eq('stripe_connect_notified', prev)
  ).select('id');
  if (claimErr) throw new Error(`notice claim failed: ${claimErr.message}`);
  if (!claimed?.length || !d.send) return {};

  // La cuenta ya cobra: 'active', o 'due' con plazo (Stripe deja cobrar
  // mientras espera el dato). En los dos casos se revisa el pago en línea.
  const online = d.canCharge && (d.send === 'active' || d.send === 'due') ? await ensureOnlinePayments(r) : undefined;

  const to = (r.notification_email as string | null)?.trim();
  if (!to) {
    logger.warn('Connect notice without notification_email', { restaurantId: r.id, kind: d.send });
    return { online };
  }
  const en = r.locale === 'en';
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
  const email = buildConnectEmail({
    kind: d.send,
    restaurantName: r.name as string,
    due: d.due,
    canCharge: d.canCharge,
    deadline: d.deadline,
    online,
    settingsUrl: `${appUrl}/app/settings#pagos`,
    supportEmail: supportEmail(en ? 'en' : 'es'),
    locale: r.locale as string | null,
    timezone: r.timezone as string | null,
  });
  const idem = createHash('sha1').update(`${eventId ?? ''}|${prev ?? ''}>${d.key}`).digest('hex');
  const sent = await sendEmail({
    to,
    subject: email.subject,
    html: email.html,
    tags: [{ name: 'category', value: `connect_${d.send}` }],
    idempotencyKey: `connect:${r.id}:${idem}`,
  });
  if (!sent) logger.error('Connect notice email not sent', { restaurantId: r.id, kind: d.send });
  return { online };
}

/**
 * #13: la primera vez que la cuenta puede cobrar, el pago en línea se enciende
 * solo (antes el dueño tenía que volver a Ajustes a prenderlo). Nunca más de
 * una vez: si después lo apaga, queda apagado.
 */
async function ensureOnlinePayments(r: {
  id: string;
  slug?: unknown;
  country_code?: unknown;
  currency?: unknown;
  payment_methods_enabled?: unknown;
  tags?: unknown;
}): Promise<ConnectOnlineState> {
  const methods = Array.isArray(r.payment_methods_enabled) && r.payment_methods_enabled.length
    ? (r.payment_methods_enabled as string[])
    : ['cash'];
  if (methods.includes('online')) return 'on';
  // Colombia cobra con Wompi, no con Stripe.
  if (String(r.country_code ?? '').toUpperCase() === 'CO' || String(r.currency ?? '').toUpperCase() === 'COP') return 'off';

  const db = createAdminClient();
  const { data: sub, error: subErr } = await db
    .from('subscriptions')
    .select('status, trial_end, current_period_end, plan_id, past_due_since')
    .eq('restaurant_id', r.id)
    .maybeSingle();
  // Sin poder leer el plan no se enciende nada: el email dice que está apagado.
  if (subErr) return 'off';
  if (!onlinePaymentsAllowedByPlan(sub)) return 'plan';

  const tags = Array.isArray(r.tags) ? (r.tags as string[]) : [];
  if (tags.includes(ONLINE_AUTO_TAG)) return 'off';

  try {
    const { error: upErr } = await db
      .from('restaurants')
      .update({ payment_methods_enabled: [...methods, 'online'] })
      .eq('id', r.id);
    if (upErr) throw new Error(upErr.message);
    const { error: tagErr } = await db.rpc('append_restaurant_tag', { p_restaurant_id: r.id, p_tag: ONLINE_AUTO_TAG });
    if (tagErr) logger.error('Failed to record online auto tag', { restaurantId: r.id, error: tagErr.message });
    revalidatePublicMenu(typeof r.slug === 'string' ? r.slug : null);
    return 'turned_on';
  } catch (e: unknown) {
    captureError(e, { route: 'connect-notify', step: 'online_auto', restaurantId: r.id });
    return 'off';
  }
}
