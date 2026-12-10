export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { getStripe } from '@/lib/stripe';
import { hasPlanAccess } from '@/lib/auth/check-plan';
import { getTenant } from '@/lib/auth/get-tenant';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { captureError } from '@/lib/error-reporting';
import { ONBOARD_ERROR_TEXT as ONBOARD_TEXT, type OnboardErrorCode } from '@/lib/payments/payment-errors';
import { RESTAURANT_ACCOUNT_CONTROLLER, isDirectChargeAccount } from '@/lib/payments/connect-account';

export async function POST(request: NextRequest) {
  // Spanish until the restaurant (and its locale) is known.
  let en = false;
  const fail = (code: OnboardErrorCode, status: number, init?: { headers?: Record<string, string> }) =>
    NextResponse.json(
      { error: en ? ONBOARD_TEXT[code].en : ONBOARD_TEXT[code].es, code },
      { status, ...init },
    );

  try {
    const ip = getClientIP(request);
    const { allowed } = await checkRateLimitAsync(`connect-onboard:${ip}`, { limit: 5, windowSec: 60 });
    if (!allowed) {
      return fail('rate_limited', 429, { headers: { 'Retry-After': '60' } });
    }

    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) {
      return fail('unauthenticated', 401);
    }

    const supabase = await createClient();
    const { data: restaurant } = await supabase
      .from('restaurants')
      .select('id, name, stripe_account_id, country_code, currency, locale')
      .eq('id', tenant.restaurantId)
      .maybeSingle();

    if (!restaurant) {
      return fail('restaurant_not_found', 404);
    }
    en = (restaurant as { locale?: string | null }).locale === 'en';

    // Pagos online: plan pago (o prueba) obligatorio.
    const hasOnlinePayments = await hasPlanAccess(restaurant.id, 'starter');
    if (!hasOnlinePayments) {
      return fail('plan_required', 403);
    }

    const countryCode = (restaurant.country_code ?? '').toUpperCase();
    const currency = (restaurant.currency ?? '').toUpperCase();
    const isColombianRestaurant = countryCode === 'CO' || currency === 'COP';
    if (isColombianRestaurant) {
      return fail('wompi_only', 400);
    }

    const stripe = getStripe();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    const stripeCountryByCurrency: Record<string, string> = {
      USD: 'US',
      MXN: 'MX',
      PEN: 'PE',
      CLP: 'CL',
      ARS: 'AR',
      EUR: 'ES',
    };
    const stripeCountry = (countryCode || stripeCountryByCurrency[currency] || 'MX').toUpperCase();

    let accountId = restaurant.stripe_account_id;

    // Una cuenta guardada que no sirve se reemplaza por una nueva:
    // - del modelo viejo (Express, destination charges): no cobra directo y
    //   Stripe no deja convertirla;
    // - B1: creada con el país equivocado (p. ej. México porque el navegador
    //   estaba en español) y SIN terminar el alta: Stripe no deja cambiarle el
    //   país. Con el alta terminada en el país correcto no se toca.
    if (accountId) {
      try {
        const existing = await stripe.accounts.retrieve(accountId);
        const wrongCountry = !existing.details_submitted
          && !!existing.country
          && existing.country.toUpperCase() !== stripeCountry;
        if (!isDirectChargeAccount(existing) || wrongCountry) {
          const old = accountId;
          accountId = null;
          // Solo se borran las que nunca terminaron el alta (las de MENIUS se
          // pueden borrar con saldo en cero); una con alta completa queda en
          // Stripe y el dueño sigue usándola desde su panel si quiere.
          if (!existing.details_submitted) {
            await stripe.accounts.del(old).catch((e: unknown) => {
              captureError(e, { route: '/api/connect/onboard', step: 'delete_replaced', accountId: old });
            });
          }
        }
      } catch (e) {
        // Si no se puede leer, se sigue con la que hay (como antes).
        captureError(e, { route: '/api/connect/onboard', step: 'retrieve_existing', accountId });
      }
    }

    if (!accountId) {
      // Cuenta propia del restaurante (direct charges): ver RESTAURANT_ACCOUNT_CONTROLLER.
      const account = await stripe.accounts.create({
        controller: RESTAURANT_ACCOUNT_CONTROLLER,
        country: stripeCountry,
        email: tenant.email,
        business_profile: {
          name: restaurant.name,
        },
        // Stripe no acepta card_payments sin transfers (probado en test mode
        // 2026-12-10: "Accounts do not currently support card_payments without
        // transfers"). transfers no cambia quién cobra ni quién responde.
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
      });

      accountId = account.id;

      // stripe_account_id lo escribe solo el servidor (el dueño no tiene UPDATE en esa columna).
      // Si no se guarda, el dueño completaría el alta en una cuenta que MENIUS
      // no conoce y el próximo clic crearía otra (A7).
      const { error: saveErr } = await createAdminClient()
        .from('restaurants')
        .update({ stripe_account_id: accountId, stripe_onboarding_complete: false })
        .eq('id', restaurant.id);
      if (saveErr) {
        captureError(saveErr, { route: '/api/connect/onboard', restaurantId: restaurant.id, accountId });
        return fail('account_not_saved', 500);
      }
    }

    const accountLink = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${appUrl}/app/settings?stripe=refresh`,
      return_url: `${appUrl}/app/settings?stripe=complete&accountId=${accountId}`,
      type: 'account_onboarding',
    });

    return NextResponse.json({ url: accountLink.url });
  } catch (err: unknown) {
    // Never echo Stripe's raw message to the owner; the details go to Sentry.
    captureError(err, { route: '/api/connect/onboard' });
    return fail('stripe_error', 500);
  }
}
