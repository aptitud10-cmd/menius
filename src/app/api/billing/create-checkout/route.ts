export const dynamic = 'force-dynamic';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { NextRequest, NextResponse } from 'next/server';
import { PLANS, isSellablePlan, type PlanId, type BillingInterval } from '@/lib/plans';
import { getTenant } from '@/lib/auth/get-tenant';
import { createLogger } from '@/lib/logger';
import { getStripe } from '@/lib/stripe';
import { captureError } from '@/lib/error-reporting';
import { withRetry } from '@/lib/retry';
import { createCheckoutSchema } from '@/lib/validations';
import {
  billingLocale,
  checkoutCardHint,
  currencyLockMessage,
  isCurrencyLockError,
  priceNotConfiguredMessage,
  regionNotActiveMessage,
  resolveProPrice,
} from '@/lib/billing/region-price';
import type { PriceRegion } from '@/lib/pricing-regions';
import { checkoutTrialEndMs } from '@/lib/billing/checkout-trial';

const logger = createLogger('billing-checkout');

export async function POST(request: NextRequest) {
  try {
    const stripe = getStripe();

    const supabase = await createClient();
    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = await request.json();
    const parsed = createCheckoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 });
    }
    const planId = parsed.data.plan_id as PlanId;
    const interval = parsed.data.interval as BillingInterval;

    const plan = PLANS[planId];
    if (!plan) {
      return NextResponse.json({ error: 'Plan no válido' }, { status: 400 });
    }
    // Un solo plan a la venta (Pro). Starter/Business siguen en el código pero no se contratan.
    if (!isSellablePlan(planId)) {
      return NextResponse.json({ error: 'Ese plan ya no está disponible' }, { status: 400 });
    }

    const { data: subscription } = await supabase
      .from('subscriptions')
      .select('stripe_customer_id, stripe_subscription_id, trial_end, status')
      .eq('restaurant_id', tenant.restaurantId)
      .maybeSingle();

    const { data: restaurant } = await supabase
      .from('restaurants')
      .select('name, country_code, locale')
      .eq('id', tenant.restaurantId)
      .maybeSingle();
    const locale = billingLocale(restaurant?.locale);

    const isLiveSubscription =
      subscription?.stripe_subscription_id &&
      (subscription.status === 'active' || subscription.status === 'trialing' || subscription.status === 'past_due');

    // Precio por el país del RESTAURANTE (nunca la IP). Con suscripción viva no
    // se cobra nada acá: se abre el portal (más abajo), así que no hace falta Price.
    let priceId = '';
    let priceRegion: PriceRegion = 'us';
    if (!isLiveSubscription) {
      const resolved = resolveProPrice(restaurant?.country_code, interval);
      priceRegion = resolved.region;
      if (!resolved.ok) {
        // Nunca caer a USD 149 en silencio para un restaurante de otra región.
        logger.error('Pro price not configured for region', {
          planId, interval, region: resolved.region, reason: resolved.reason, restaurantId: tenant.restaurantId,
        });
        captureError(new Error(`Pro price not configured for region ${resolved.region} (${interval})`), {
          route: '/api/billing/create-checkout',
          restaurantId: tenant.restaurantId,
          region: resolved.region,
          reason: resolved.reason,
        });
        return resolved.reason === 'region_not_configured'
          ? NextResponse.json({ error: regionNotActiveMessage(locale), code: 'region_price_not_active' }, { status: 409 })
          : NextResponse.json({ error: priceNotConfiguredMessage(locale), code: 'price_not_configured' }, { status: 400 });
      }
      priceId = resolved.priceId;
      logger.info('Creating checkout', { planId, interval, region: resolved.region, priceId: priceId.substring(0, 12) + '...' });
    }

    let customerId = subscription?.stripe_customer_id;
    const isNewCustomer = !customerId;

    if (!customerId) {
      logger.info('Creating Stripe customer');
      const userEmail = (await supabase.auth.getUser()).data.user?.email;
      const customer = await withRetry(
        () => stripe.customers.create({
          email: userEmail,
          name: restaurant?.name ?? '',
          // Idioma de los recibos y facturas que Stripe manda por correo; sin
          // esto salen en inglés también para los restaurantes en español.
          preferred_locales: [locale === 'en' ? 'en' : 'es-419'],
          metadata: { restaurant_id: tenant.restaurantId, user_id: tenant.userId },
        }),
        { context: 'create-customer' },
      );
      customerId = customer.id;

      // Upsert, not update: with no subscriptions row yet (a restaurant that
      // never started a trial) an .update() matches nothing and silently drops
      // the customer id. The next checkout attempt then creates a SECOND Stripe
      // customer for the same restaurant, and the webhook — which resolves the
      // restaurant by stripe_customer_id — can't tie the payment back to it.
      // Two distinct cases, kept apart on purpose. An upsert writes every key it
      // is given, so folding them together would stamp plan_id/status onto an
      // existing row — overwriting a live trial with whatever plan the owner
      // happens to be looking at on the pricing page.
      // Admin client: owners only have SELECT on subscriptions (the session
      // client's write matched nothing and failed silently). The owner was
      // verified above with getTenant({ ownerOnly: true }).
      const adminDb = createAdminClient();
      const { error: linkError } = subscription
        // Row exists: touch nothing but the customer id.
        ? await adminDb
            .from('subscriptions')
            .update({ stripe_customer_id: customerId })
            .eq('restaurant_id', tenant.restaurantId)
        // No row: insert one. plan_id and status are NOT NULL with no default,
        // so they have to be supplied. 'canceled' is what
        // billing-reconciliation assigns to a restaurant with no live
        // subscription; the webhook promotes both once Stripe confirms payment.
        : await adminDb
            .from('subscriptions')
            .insert({
              restaurant_id: tenant.restaurantId,
              stripe_customer_id: customerId,
              plan_id: planId,
              status: 'canceled',
            });

      // Don't send the owner to a checkout whose payment we won't be able to
      // attribute. Better a retryable error than a charge with no subscription.
      if (linkError) {
        logger.error('Failed to persist stripe_customer_id', {
          error: linkError.message,
          restaurantId: tenant.restaurantId,
          customerId,
        });
        captureError(linkError, { route: '/api/billing/create-checkout', restaurantId: tenant.restaurantId });
        return NextResponse.json(
          { error: 'No se pudo iniciar el pago. Intentá de nuevo.' },
          { status: 500 },
        );
      }
    }

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app').trim();
    logger.info('App URL', { appUrl });

    if (!appUrl.startsWith('http')) {
      return NextResponse.json({ error: `APP_URL inválida: ${appUrl}` }, { status: 500 });
    }

    if (isLiveSubscription) {
      logger.info('Redirecting to billing portal');
      const portalSession = await withRetry(
        () => stripe.billingPortal.sessions.create({ customer: customerId!, return_url: `${appUrl}/app/billing` }),
        { context: 'create-portal-session' },
      );
      return NextResponse.json({ url: portalSession.url });
    }

    const hasValidTrial =
      !subscription?.stripe_subscription_id &&
      subscription?.status === 'trialing' &&
      subscription?.trial_end &&
      new Date(subscription.trial_end) > new Date();
    const trialEndMs = hasValidTrial ? checkoutTrialEndMs(subscription!.trial_end) : null;

    const cardHint = checkoutCardHint(priceRegion, locale);

    // Sales tax de EE. UU. con Stripe Tax: APAGADO hasta que MENIUS LLC tenga el
    // Certificate of Authority de NY (cobrar el impuesto sin registro es ilegal).
    // Al prenderlo (STRIPE_AUTOMATIC_TAX_US=true en Vercel), Stripe calcula por la
    // dirección del restaurante y cobra solo donde hay registro cargado en
    // Stripe Tax (hoy NY): $149 + tax en NY, $149 en el resto.
    const usAutomaticTax = priceRegion === 'us' && process.env.STRIPE_AUTOMATIC_TAX_US === 'true';

    logger.info('Creating checkout session', { customerId, hasValidTrial, region: priceRegion });
    let session;
    try {
      session = await withRetry(
        () => stripe.checkout.sessions.create({
          customer: customerId!,
          // Datos fiscales del restaurante (NIF-IVA, VAT, RFC, NIT, RUT) y dirección
          // completa: los pide la factura de Stripe y los va a necesitar Stripe Tax.
          // customer_update guarda nombre y dirección en el Customer (Stripe lo exige
          // para tax_id_collection cuando el Customer ya existe).
          // Fuera de EE. UU. automatic_tax NO se activa todavía: falta la consulta al
          // contador sobre dónde registrarse (informe precios-por-pais.md, sección 5.3).
          // En EE. UU. solo con usAutomaticTax (arriba).
          ...(priceRegion !== 'us'
            ? {
                tax_id_collection: { enabled: true },
                billing_address_collection: 'required' as const,
                customer_update: { address: 'auto' as const, name: 'auto' as const },
              }
            : usAutomaticTax
              ? {
                  automatic_tax: { enabled: true },
                  billing_address_collection: 'required' as const,
                  customer_update: { address: 'auto' as const, name: 'auto' as const },
                }
              : {}),
          allowed_payment_method_types: ['card'],
          // LatAm: sugerir crédito sobre débito (muchos bancos rechazan los cobros
          // mensuales del exterior con débito). Texto sobre el botón de pagar.
          ...(cardHint ? { custom_text: { submit: { message: cardHint } } } : {}),
          // Require a card even when the subscription starts with a trial.
          // Without this, Stripe skips card collection for trials and customers
          // simply vanish at trial_end with no payment method on file — the root
          // cause of the ~4% trial→paid conversion. With 'always', the card is
          // captured up front and the first charge fires automatically at trial_end
          // unless the customer cancels.
          payment_method_collection: 'always',
          line_items: [{ price: priceId, quantity: 1 }],
          mode: 'subscription',
          success_url: `${appUrl}/app/billing?checkout=success`,
          cancel_url: `${appUrl}/app/billing?checkout=cancel`,
          subscription_data: {
            // Al menos 48 h (regla de Stripe Checkout): ver checkoutTrialEndMs.
            ...(trialEndMs !== null
              ? { trial_end: Math.floor(trialEndMs / 1000) }
              : {}),
            metadata: { restaurant_id: tenant.restaurantId, plan_id: planId },
          },
          metadata: { restaurant_id: tenant.restaurantId, plan_id: planId },
        }),
        { context: 'create-checkout-session' },
      );
    } catch (err: unknown) {
      // Customer que ya pagó en otra moneda (p. ej. USD 149) y ahora le toca MXN:
      // Stripe lo bloquea. Mensaje claro en vez del 500 genérico.
      if (isCurrencyLockError(err)) {
        logger.error('Stripe currency lock on checkout', {
          restaurantId: tenant.restaurantId, customerId, region: priceRegion, isNewCustomer,
        });
        captureError(err, { route: '/api/billing/create-checkout', restaurantId: tenant.restaurantId, region: priceRegion });
        return NextResponse.json(
          { error: currencyLockMessage(locale, priceRegion), code: 'currency_locked' },
          { status: 409 },
        );
      }
      throw err;
    }

    return NextResponse.json({ url: session.url });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const name = err instanceof Error ? err.constructor.name : 'Unknown';
    const stripeCode = (err as any)?.code ?? (err as any)?.type ?? '';
    logger.error('Billing checkout error', { error: message, type: name, stripeCode });
    captureError(err, { route: '/api/billing/create-checkout' });
    return NextResponse.json(
      { error: message, code: stripeCode || name },
      { status: 500 },
    );
  }
}
