export const dynamic = 'force-dynamic';

import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { createLogger } from '@/lib/logger';
import { getStripe } from '@/lib/stripe';
import { captureError } from '@/lib/error-reporting';

const logger = createLogger('billing-portal');

/**
 * Abre el portal de Stripe. Con `{ flow: 'cancel' }` entra directo a la pantalla
 * "Cancelar plan" de la suscripción (el "Sí, cancelar" de Billing): antes caía
 * en la portada del portal y el dueño tenía que buscar el botón.
 */
export async function POST(request: Request) {
  try {
    const stripe = getStripe();

    let flow: 'cancel' | null = null;
    try {
      const body = await request.json() as { flow?: unknown };
      if (body?.flow === 'cancel') flow = 'cancel';
    } catch { /* sin cuerpo: portal normal */ }

    const supabase = await createClient();
    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { data: subscription } = await supabase
      .from('subscriptions')
      .select('stripe_customer_id, stripe_subscription_id')
      .eq('restaurant_id', tenant.restaurantId)
      .maybeSingle();

    if (!subscription?.stripe_customer_id) {
      return NextResponse.json({ error: 'No hay suscripción activa' }, { status: 400 });
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    const returnUrl = `${appUrl}/app/billing`;

    if (flow === 'cancel' && subscription.stripe_subscription_id) {
      try {
        const cancelSession = await stripe.billingPortal.sessions.create({
          customer: subscription.stripe_customer_id,
          return_url: returnUrl,
          flow_data: {
            type: 'subscription_cancel',
            subscription_cancel: { subscription: subscription.stripe_subscription_id },
            after_completion: { type: 'redirect', redirect: { return_url: returnUrl } },
          },
        });
        return NextResponse.json({ url: cancelSession.url });
      } catch (err: unknown) {
        // Ya cancelada, terminada o sin permiso de cancelar en el portal: se abre
        // el portal normal, que muestra el estado real.
        logger.warn('Portal cancel flow rejected, opening portal home', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: subscription.stripe_customer_id,
      return_url: returnUrl,
    });

    return NextResponse.json({ url: portalSession.url });
  } catch (err: unknown) {
    logger.error('Billing portal error', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/billing/portal' });
    // Generic message — real error is logged + in Sentry; err.message would leak internals.
    return NextResponse.json({ error: 'Error' }, { status: 500 });
  }
}
