export const dynamic = "force-dynamic";

import { createAdminClient } from "@/lib/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimitAsync, getClientIP } from "@/lib/rate-limit";
import { getStripe } from "@/lib/stripe";
import { captureError } from "@/lib/error-reporting";
import type { PaymentErrorCode } from "@/lib/payments/payment-errors";
import { fillMissingCustomerEmail } from "@/lib/orders/fill-customer-email";
import { IN_STORE_PAYMENT_METHOD_TYPES, isInStorePaymentIntent } from "@/lib/payments/in-store";

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request);
    const { allowed } = await checkRateLimitAsync(`pay-intent:${ip}`, {
      limit: 10,
      windowSec: 60,
    });
    if (!allowed) {
      return NextResponse.json(
        { error: "Too many requests", code: "rate_limited" satisfies PaymentErrorCode },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    }

    const body = await request.json();
    const order_id = body.order_id;

    if (
      !order_id ||
      typeof order_id !== "string" ||
      !/^[0-9a-f-]{36}$/.test(order_id)
    ) {
      return NextResponse.json(
        { error: "Valid order_id required", code: "invalid_request" satisfies PaymentErrorCode },
        { status: 400 },
      );
    }

    const adminDb = createAdminClient();
    const { data: order } = await adminDb
      .from("orders")
      .select(
        "id, status, total, tip_amount, order_number, payment_intent_id, payment_status, restaurant_id, customer_token, payment_method, stripe_account_id, restaurants ( currency, stripe_account_id, stripe_onboarding_complete )",
      )
      .eq("id", order_id)
      .maybeSingle();

    // Only whoever placed the order (holds its tracking token) can charge it,
    // and only orders placed to be paid online.
    const orderToken = (order as { customer_token?: string | null } | null)?.customer_token;
    if (!order || typeof body.t !== "string" || !orderToken || body.t !== orderToken) {
      return NextResponse.json(
        { error: "Orden no encontrada", code: "order_not_found" satisfies PaymentErrorCode },
        { status: 404 },
      );
    }
    if ((order as { payment_method?: string }).payment_method === "cash") {
      return NextResponse.json(
        { error: "Este pedido se paga en efectivo.", code: "cash_order" satisfies PaymentErrorCode },
        { status: 409 },
      );
    }

    // Ya cobrado (p. ej. segundo toque de Apple Pay tras un corte de red): no
    // es un error. Antes respondía 409 y el cliente veía "Payment failed" con
    // la plata ya cobrada.
    if ((order as any).payment_status === "paid") {
      return NextResponse.json({ alreadyPaid: true });
    }

    // W10: un pedido cancelado no se cobra (antes solo se miraba "paid").
    if ((order as { status?: string }).status === "cancelled") {
      return NextResponse.json(
        { error: "Este pedido ya no acepta pagos.", code: "order_closed" satisfies PaymentErrorCode },
        { status: 409 },
      );
    }

    // Apple/Google Pay: email de la cuenta del wallet, solo si el cliente no
    // escribió uno (no pisa). Antes de cobrar: el recibo sale al confirmarse.
    await fillMissingCustomerEmail(adminDb, order.id as string, body.payer_email);

    const rest = (order as any)?.restaurants;
    const connectedAccount: string | null = rest?.stripe_onboarding_complete
      ? (rest?.stripe_account_id ?? null)
      : null;

    const currency = (rest?.currency || "usd").toLowerCase();
    const amount = Math.round(Number(order.total) * 100);

    // Idempotency: if a PaymentIntent already exists for this order, retrieve and return it.
    // Solo si se creó en la cuenta actual del restaurante: el botón de Apple
    // Pay se carga con esa cuenta y no puede confirmar un pago de otra.
    const prevAccount = (order as { stripe_account_id?: string | null }).stripe_account_id ?? null;
    if (order.payment_intent_id && connectedAccount && prevAccount === connectedAccount) {
      const stripeClient = getStripe();
      try {
        let existing = await stripeClient.paymentIntents.retrieve(
          order.payment_intent_id,
          {},
          { stripeAccount: connectedAccount },
        );
        // Cobrado pero el webhook todavía no marcó el pedido: confirmar de
        // nuevo ese PaymentIntent da error en Stripe.js.
        if (existing.status === "succeeded") {
          return NextResponse.json({ alreadyPaid: true });
        }
        // Solo se reusa un cobro creado para el pago en la tienda (mismos
        // métodos que Stripe Elements). Uno de la página de Stripe (pedido de
        // antes del cambio, respaldo prendido, tarjeta rechazada allá) o de los
        // métodos automáticos de antes no se puede confirmar desde la tienda:
        // se crea uno nuevo (la clave incluye el cobro anterior, no choca). El
        // viejo se cancela si se puede; si es de una sesión de Stripe todavía
        // abierta, Stripe no deja y vence solo (un pago doble se devuelve).
        if (!isInStorePaymentIntent(existing.allowed_payment_method_types)) {
          if (existing.status === "requires_payment_method") {
            await stripeClient.paymentIntents
              .cancel(existing.id, {}, { stripeAccount: connectedAccount })
              .catch(() => {});
          }
        } else {
          // El restaurante cambió el pedido (quitó un plato) antes del pago:
          // se cobra el total de ahora, no el de cuando se creó el cobro.
          if (existing.status === "requires_payment_method" && existing.amount !== amount && amount > 0) {
            existing = await stripeClient.paymentIntents.update(existing.id, { amount }, { stripeAccount: connectedAccount });
          }
          if (existing.status !== "canceled") {
            return NextResponse.json({ clientSecret: existing.client_secret, amount: existing.amount, currency: existing.currency });
          }
        }
        // Cancelado o de otro tipo: se crea uno nuevo.
      } catch {
        // PI not found on Stripe (e.g. different account) — fall through to create
      }
    }

    if (amount <= 0) {
      return NextResponse.json({ error: "Monto inválido", code: "invalid_amount" satisfies PaymentErrorCode }, { status: 400 });
    }

    if (!connectedAccount) {
      return NextResponse.json(
        {
          error:
            "El pago en línea no está disponible para este restaurante aún. Por favor paga en persona.",
          code: "online_unavailable" satisfies PaymentErrorCode,
        },
        { status: 400 },
      );
    }

    // Pedido que ya se empezó a cobrar en OTRA cuenta (el restaurante se
    // reconectó a mitad de pedido): no se pisa la cuenta, porque un pago viejo
    // que se complete allá quedaría cobrado y sin marcar. Se pide rehacer.
    if (prevAccount && prevAccount !== connectedAccount) {
      return NextResponse.json(
        { error: "El restaurante cambió su cuenta de pagos. Haz el pedido de nuevo.", code: "order_closed" satisfies PaymentErrorCode },
        { status: 409 },
      );
    }

    // Direct charge: el pago nace en la cuenta Stripe del restaurante, que paga
    // las tarifas de Stripe y responde por reembolsos y disputas.
    const intentParams: import("stripe").Stripe.PaymentIntentCreateParams = {
      amount,
      currency,
      // Los mismos que Stripe Elements en la tienda (lib/payments/in-store).
      allowed_payment_method_types: [...IN_STORE_PAYMENT_METHOD_TYPES],
      metadata: {
        order_id: order.id,
        order_number: order.order_number ?? "",
        // La propina se ve aparte en el panel de Stripe del restaurante.
        ...(Number(order.tip_amount) > 0 ? { tip_amount: Number(order.tip_amount).toFixed(2) } : {}),
      },
    };

    const stripe = getStripe();
    // Dos toques seguidos (o Apple Pay y la tarjeta a la vez) no crean dos
    // cobros: la clave depende del cobro anterior del pedido y del monto, así
    // que un reintento devuelve el mismo y uno nuevo (tras cancelar) es otro.
    const paymentIntent = await stripe.paymentIntents.create(intentParams, {
      stripeAccount: connectedAccount,
      idempotencyKey: `order-pi:${order.id}:${order.payment_intent_id || "0"}:${amount}`,
    });

    // Persist so retries return the same PI instead of creating duplicates, y
    // la cuenta que lo cobra (el webhook solo acepta el pago si viene de ahí;
    // los reembolsos se emiten ahí).
    // Si no se guarda, un reintento crearía un segundo cobro: se cancela este
    // PaymentIntent (todavía sin confirmar) y el cliente vuelve a intentar.
    const { error: saveErr } = await adminDb
      .from("orders")
      .update({ payment_intent_id: paymentIntent.id, stripe_account_id: connectedAccount })
      .eq("id", order_id);
    if (saveErr) {
      captureError(saveErr, { route: "/api/payments/intent", orderId: order_id, step: "save-pi" });
      await stripe.paymentIntents.cancel(paymentIntent.id, {}, { stripeAccount: connectedAccount }).catch(() => {});
      return NextResponse.json(
        { error: "Error creating payment intent", code: "payment_start_failed" satisfies PaymentErrorCode },
        { status: 500 },
      );
    }

    return NextResponse.json({ clientSecret: paymentIntent.client_secret, amount, currency });
  } catch (err: unknown) {
    captureError(err, { route: "/api/payments/intent" });
    // Generic message — real error is in Sentry; err.message would leak Stripe/DB internals.
    return NextResponse.json(
      { error: "Error creating payment intent", code: "payment_start_failed" satisfies PaymentErrorCode },
      { status: 500 },
    );
  }
}
