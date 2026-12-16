export const dynamic = 'force-dynamic';

import { createAdminClient } from '@/lib/supabase/admin';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { getStripe } from '@/lib/stripe';
import { captureError } from '@/lib/error-reporting';
import type { PaymentErrorCode } from '@/lib/payments/payment-errors';
import { checkoutBranding, checkoutLineName, createBrandedCheckoutSession } from '@/lib/payments/checkout-branding';

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request);
    const { allowed } = await checkRateLimitAsync(`pay-checkout:${ip}`, { limit: 10, windowSec: 60 });
    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: 'rate_limited' satisfies PaymentErrorCode },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const body = await request.json();
    const { order_id, slug, t } = body;
    if (!order_id || typeof order_id !== 'string' || !/^[0-9a-f-]{36}$/.test(order_id)) {
      return NextResponse.json({ error: 'Valid order_id required', code: 'invalid_request' satisfies PaymentErrorCode }, { status: 400 });
    }
    if (!slug || typeof slug !== 'string') {
      return NextResponse.json({ error: 'slug required', code: 'invalid_request' satisfies PaymentErrorCode }, { status: 400 });
    }

    const adminDb = createAdminClient();

    // Fetch order with restaurant info — no need to re-fetch order_items since
    // we use the already-validated order.total (includes delivery, tip, discounts, tax)
    const { data: order, error } = await adminDb
      .from('orders')
      .select(`
        id, order_number, status, total, tip_amount, customer_name, restaurant_id, payment_status, customer_token, payment_method, stripe_account_id, order_type, customer_locale,
        restaurants ( currency, stripe_account_id, stripe_onboarding_complete, name, logo_url, config_overrides )
      `)
      .eq('id', order_id)
      .maybeSingle();

    // Only whoever placed the order (holds its tracking token) can start its
    // payment, and only for orders placed to be paid online.
    const orderToken = (order as { customer_token?: string | null } | null)?.customer_token;
    if (error || !order || typeof t !== 'string' || !orderToken || t !== orderToken) {
      return NextResponse.json({ error: 'Orden no encontrada', code: 'order_not_found' satisfies PaymentErrorCode }, { status: 404 });
    }
    if ((order as { payment_method?: string }).payment_method === 'cash') {
      return NextResponse.json({ error: 'Este pedido se paga en efectivo.', code: 'cash_order' satisfies PaymentErrorCode }, { status: 409 });
    }

    // Don't create a new Stripe session if already paid
    if ((order as any).payment_status === 'paid') {
      return NextResponse.json({ error: 'Este pedido ya fue pagado.', code: 'already_paid' satisfies PaymentErrorCode }, { status: 409 });
    }
    // Un pedido cancelado (p. ej. la sesión anterior expiró) no se vuelve a cobrar.
    if ((order as any).status !== 'pending') {
      return NextResponse.json({ error: 'Este pedido ya no acepta pagos.', code: 'order_closed' satisfies PaymentErrorCode }, { status: 409 });
    }

    const rest = (order as any).restaurants;
    const currency = (rest?.currency || 'usd').toLowerCase();
    const connectedAccount = rest?.stripe_onboarding_complete ? rest?.stripe_account_id : null;

    if (currency === 'cop') {
      return NextResponse.json(
        { error: 'This restaurant uses Wompi for online payments.', code: 'wompi_only' satisfies PaymentErrorCode },
        { status: 400 }
      );
    }

    if (!connectedAccount) {
      return NextResponse.json(
        {
          error:
            'El pago en línea no está disponible para este restaurante aún. Por favor paga en persona.',
          code: 'online_unavailable' satisfies PaymentErrorCode,
        },
        { status: 400 }
      );
    }

    // Use the server-validated order total as a single line item.
    // This guarantees the charged amount matches the DB total (subtotal + delivery +
    // tip + tax - discounts) and avoids re-summing items which could miss fees.
    const lineItems: import('stripe').Stripe.Checkout.SessionCreateParams['line_items'] = [
      {
        price_data: {
          currency,
          product_data: {
            name: checkoutLineName(order.order_number, (order as { order_type?: string | null }).order_type, (order as { customer_locale?: string | null }).customer_locale === 'en'),
          },
          unit_amount: Math.round(Number(order.total) * 100),
        },
        quantity: 1,
      },
    ];

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';

    // Direct charge (mismo modelo que /api/orders): el pago nace en la cuenta
    // Stripe del restaurante, que paga las tarifas de Stripe y responde por
    // reembolsos y disputas. MENIUS no cobra nada por pedido.
    // Se guarda en el pedido qué cuenta lo cobra ANTES de crear la sesión: el
    // webhook solo acepta el pago si viene de esa cuenta, y los reembolsos se
    // emiten ahí aunque el restaurante cambie de cuenta después.
    // Si el pedido ya se empezó a cobrar en OTRA cuenta (el restaurante se
    // reconectó a mitad de pedido), no se pisa: un pago viejo que se complete
    // en la cuenta anterior quedaría cobrado y sin marcar. Se pide rehacer.
    const prevAccount = (order as { stripe_account_id?: string | null }).stripe_account_id ?? null;
    if (prevAccount && prevAccount !== connectedAccount) {
      return NextResponse.json({ error: 'El restaurante cambió su cuenta de pagos. Haz el pedido de nuevo.', code: 'order_closed' satisfies PaymentErrorCode }, { status: 409 });
    }
    const { error: acctErr } = await adminDb
      .from('orders')
      .update({ stripe_account_id: connectedAccount })
      .eq('id', order.id);
    if (acctErr) throw new Error(`could not save stripe_account_id: ${acctErr.message}`);

    const sessionParams: import('stripe').Stripe.Checkout.SessionCreateParams = {
      line_items: lineItems,
      mode: 'payment',
      allowed_payment_method_types: ['card'],
      // VIEW-ONLY customer_token here — the driver action token must never reach
      // browser history or the PSP's logs via redirect URLs.
      success_url: `${appUrl}/${slug}/orden/${order.order_number}?paid=true${(order as any).customer_token ? `&t=${(order as any).customer_token}` : ''}`,
      cancel_url: `${appUrl}/${slug}/orden/${order.order_number}?paid=false${(order as any).customer_token ? `&t=${(order as any).customer_token}` : ''}`,
      metadata: {
        order_id: order.id,
        order_number: order.order_number,
      },
      payment_intent_data: {
        metadata: {
          order_id: order.id,
          order_number: order.order_number,
          // La propina se ve aparte en el panel de Stripe del restaurante.
          ...(Number(order.tip_amount) > 0 ? { tip_amount: Number(order.tip_amount).toFixed(2) } : {}),
        },
      },
    };

    // Idempotency: a double-click (or network retry) with the same order must not
    // create a second Checkout Session — that risks charging the customer twice.
    // Keying on order_id makes Stripe return the same session for repeat requests.
    const stripe = getStripe();
    const session = await createBrandedCheckoutSession(
      stripe,
      sessionParams,
      checkoutBranding({ name: rest?.name, logo_url: rest?.logo_url, config_overrides: rest?.config_overrides }),
      { stripeAccount: connectedAccount, idempotencyKey: `checkout:${order.id}` },
    );

    return NextResponse.json({ url: session.url });
  } catch (err: unknown) {
    captureError(err, { route: '/api/payments/checkout' });
    // Generic message to the client — the real error is in Sentry. Returning
    // err.message would leak Stripe/DB internals.
    return NextResponse.json({ error: 'Error creando sesión de pago', code: 'payment_start_failed' satisfies PaymentErrorCode }, { status: 500 });
  }
}
