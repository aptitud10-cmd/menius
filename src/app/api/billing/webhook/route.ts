export const dynamic = "force-dynamic";

import { createAdminClient } from "@/lib/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { getPlanByStripePrice, getIntervalByStripePrice } from "@/lib/plans";
import { createLogger } from "@/lib/logger";
import {
  getStripe,
  getWebhookSecret,
  getSubscriptionPeriod,
  getInvoiceSubscriptionId,
  unixToIso,
} from "@/lib/stripe";
import { captureError } from "@/lib/error-reporting";
import { flagPriceArbitrage } from "@/lib/billing/price-arbitrage";
import { createDashboardNotification } from "@/lib/notifications/dashboard-notifications";
import { sendTelegramAlert } from "@/lib/notifications/telegram";
import {
  emailForSubscriptionChange,
  emailForSubscriptionDeleted,
  sendSubscriptionEmail,
  notifyAdminsOfSubscription,
  type PrevSubscriptionRow,
} from "@/lib/billing/subscription-emails";

const logger = createLogger("billing-webhook");

export async function POST(request: NextRequest) {
  try {
    const stripe = getStripe();
    const webhookSecret = getWebhookSecret();

    const body = await request.text();
    const signature = request.headers.get("stripe-signature");

    if (!signature) {
      return NextResponse.json({ error: "Missing signature" }, { status: 400 });
    }

    let event;
    try {
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
    } catch {
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    }

    // MENIUS plans are billed on the platform account only. An event carrying
    // `account` comes from a restaurant's own Stripe account (direct charges):
    // its customers/subscriptions are theirs, never a MENIUS plan.
    if (event.account) {
      return NextResponse.json({ received: true, skipped: "connected_account" });
    }

    const supabase = createAdminClient();

    // Idempotency: claim the event BEFORE processing (unique constraint on event_id)
    const eventId = event.id;
    const { error: claimErr } = await supabase
      .from("processed_webhook_events")
      .insert({
        event_id: eventId,
        event_type: event.type,
        processed_at: new Date().toISOString(),
      });

    if (claimErr) {
      if ((claimErr as any).code === "23505") {
        return NextResponse.json({ received: true, skipped: true });
      }
      logger.error("Failed to claim webhook event", {
        eventId,
        error: claimErr.message,
      });
      return NextResponse.json({ error: "claim failed" }, { status: 500 });
    }

    // Signals "this event must be retried". Thrown rather than returned on
    // purpose: the claim row above is inserted BEFORE processing, so a bare
    // `return 500` would leave the claim in place — Stripe's retry would then hit
    // the 23505 branch and be answered `{ skipped: true }` with 200. The event
    // would be dropped for good. Throwing routes through the catch below, which
    // deletes the claim first, so the retry actually re-processes.
    class RetryableWebhookError extends Error {
      // Subclassing alone leaves .name as "Error"; the outer catch matches on it.
      name = "RetryableWebhookError";
    }

    const auditLog = async (
      restaurantId: string | null,
      action: string,
      oldStatus: string | null,
      newStatus: string,
      meta: Record<string, unknown> = {},
    ) => {
      if (!restaurantId) return;
      const { error: auditErr } = await supabase
        .from("subscription_audit_log")
        .insert({
          restaurant_id: restaurantId,
          action,
          old_status: oldStatus,
          new_status: newStatus,
          metadata: {
            stripe_event_id: eventId,
            stripe_event_type: event.type,
            ...meta,
          },
        });
      if (auditErr) {
        logger.warn("audit_log insert failed", {
          eventId,
          restaurantId,
          error: auditErr.message,
        });
      }
    };

    // Resolve restaurant_id from customer_id when metadata is missing
    const resolveRestaurantId = async (
      restaurantId: string | null,
      customerId: string | null,
    ): Promise<string | null> => {
      if (restaurantId) return restaurantId;
      if (!customerId) return null;
      const { data: subRow } = await supabase
        .from("subscriptions")
        .select("restaurant_id")
        .eq("stripe_customer_id", customerId)
        .maybeSingle();
      return subRow?.restaurant_id ?? null;
    };

    try {
      switch (event.type) {
        case "customer.subscription.created":
        case "customer.subscription.updated": {
          const sub = event.data.object as any;
          const restaurantId = sub.metadata?.restaurant_id;
          const customerId = sub.customer as string;

          if (!restaurantId && !customerId) break;

          // Get previous status for audit trail
          const resolvedId = await resolveRestaurantId(
            restaurantId,
            customerId,
          );
          let previousStatus: string | null = null;
          let prevRow: PrevSubscriptionRow | null = null;
          if (resolvedId) {
            const { data: prevSub } = await supabase
              .from("subscriptions")
              .select("status, stripe_subscription_id, cancel_at")
              .eq("restaurant_id", resolvedId)
              .maybeSingle();
            previousStatus = prevSub?.status ?? null;
            prevRow = prevSub ?? null;
          }

          const priceId = sub.items?.data?.[0]?.price?.id;
          const plan = priceId ? getPlanByStripePrice(priceId) : null;
          const interval = priceId
            ? getIntervalByStripePrice(priceId)
            : "monthly";

          // Trust Stripe's status; only override 'active' → 'trialing' when Stripe
          // hasn't yet transitioned (rare race), never the reverse.
          let status = sub.status;
          if (
            status === "trialing" &&
            sub.trial_end &&
            new Date(sub.trial_end * 1000) < new Date()
          ) {
            // Trial already expired but Stripe hasn't sent updated status yet — keep as trialing
            // and let Stripe's next event correct it. Do NOT force to canceled here.
            status = "trialing";
          }

          // Period lives on sub.items[] since Basil — see getSubscriptionPeriod.
          const { startIso, endIso } = getSubscriptionPeriod(sub);

          const updateData: Record<string, any> = {
            // Also the customer id: it is what the portal and the invoice
            // events look the row up by, and it was not always saved at checkout.
            ...(customerId ? { stripe_customer_id: customerId } : {}),
            stripe_subscription_id: sub.id,
            status,
            stripe_price_id: priceId ?? null,
            current_period_start: startIso,
            current_period_end: endIso,
            updated_at: new Date().toISOString(),
          };

          // A scheduled cancellation is NOT canceled yet: canceled_at is only set
          // when the subscription is actually deleted (handled below). Stripe
          // marks it two ways: cancel_at_period_end (classic) or, with
          // billing_mode "flexible" — what the customer portal uses now — a
          // cancel_at timestamp with cancel_at_period_end false. Reading only
          // the first left a portal cancellation unrecorded (2026-12-16).
          if (sub.cancel_at) {
            updateData.cancel_at = unixToIso(sub.cancel_at);
          } else if (sub.cancel_at_period_end) {
            updateData.cancel_at = endIso;
          } else {
            updateData.cancel_at = null;
          }

          if (plan) {
            updateData.plan_id = plan.id;
          }

          if (sub.trial_start) {
            updateData.trial_start = new Date(
              sub.trial_start * 1000,
            ).toISOString();
          }
          if (sub.trial_end) {
            updateData.trial_end = new Date(sub.trial_end * 1000).toISOString();
          }

          // Keep the dunning grace clock in sync with Stripe's status:
          //  - entering past_due  → stamp the clock if not already set
          //  - leaving past_due    → clear it (payment recovered or plan changed)
          if (status === "past_due") {
            if (previousStatus !== "past_due") {
              updateData.past_due_since = new Date().toISOString();
              updateData.dunning_stage = 0;
            }
          } else {
            updateData.past_due_since = null;
            updateData.dunning_stage = 0;
          }

          // A .update() that matches no row returns { error: null } — success, as
          // far as this code could tell. So a paid subscription for a restaurant
          // with no subscriptions row was answered 200, Stripe marked the webhook
          // delivered and never retried, and the payment landed with no plan
          // attached. Count the rows and treat zero as the failure it is.
          let dbError;
          let matched: number | null = null;
          if (restaurantId) {
            const r = await supabase
              .from("subscriptions")
              .update(updateData, { count: "exact" })
              .eq("restaurant_id", restaurantId);
            dbError = r.error;
            matched = r.count;
          } else {
            const r = await supabase
              .from("subscriptions")
              .update(updateData, { count: "exact" })
              .eq("stripe_customer_id", customerId);
            dbError = r.error;
            matched = r.count;
          }

          if (!dbError && matched === 0) {
            logger.error("Subscription webhook matched no row", {
              event: event.type,
              stripeSubscriptionId: sub.id,
              restaurantId: restaurantId ?? null,
              customerId,
            });
            captureError(
              new Error(
                `Subscription ${sub.id} could not be linked: no subscriptions row for ` +
                  (restaurantId
                    ? `restaurant ${restaurantId}`
                    : `customer ${customerId}`),
              ),
              {
                route: "/api/billing/webhook",
                restaurantId: restaurantId ?? undefined,
              },
            );
            // Retry: a concurrent checkout may create the row moments later, in
            // which case Stripe's next attempt succeeds on its own.
            throw new RetryableWebhookError(
              `no subscriptions row to link for subscription ${sub.id}`,
            );
          }

          if (dbError) {
            logger.error("DB update failed for subscription event", {
              event: event.type,
              error: dbError.message,
            });
            captureError(new Error(dbError.message), {
              route: "/api/billing/webhook",
              restaurantId: resolvedId ?? undefined,
            });
            // Throw, don't return: the catch below deletes the claim row so
            // Stripe's retry re-processes instead of being skipped as duplicate.
            throw new RetryableWebhookError(dbError.message);
          }

          await auditLog(
            resolvedId,
            `webhook_${event.type}`,
            previousStatus,
            status,
            { plan_id: plan?.id, interval },
          );

          // Correo al dueño: "Ya eres Pro" / "Te suscribiste" / "Cancelaste".
          // Antes solo había campanita en el panel y nadie recibía nada.
          if (resolvedId) {
            const ownerEmail = emailForSubscriptionChange({
              prev: prevRow,
              subId: sub.id as string,
              status,
              priceId: priceId ?? null,
              periodEndIso: endIso,
              trialEndIso: (updateData.trial_end as string | undefined) ?? null,
              cancelAtIso: (updateData.cancel_at as string | null) ?? null,
              // Los correos hablan de "Pro": los planes viejos (starter/business) no.
              hasPlan: plan?.id === "pro",
            });
            if (ownerEmail) {
              await sendSubscriptionEmail(supabase, resolvedId, ownerEmail);
              await notifyAdminsOfSubscription(supabase, resolvedId, sub.id as string, ownerEmail);
            }
          }

          // Arbitraje: precio de LatAm (niveles C/D) pagado con tarjeta de EE. UU.
          // Solo se avisa para revisión manual; el cobro sigue. Se mira al crear la
          // suscripción y cuando cambian el Price o la tarjeta (previous_attributes),
          // no en cada update. Nunca tira el webhook.
          const previousAttributes =
            (event.data as { previous_attributes?: Record<string, unknown> })
              .previous_attributes ?? {};
          if (
            priceId &&
            (event.type === "customer.subscription.created" ||
              "items" in previousAttributes ||
              "default_payment_method" in previousAttributes)
          ) {
            await flagPriceArbitrage({
              stripe,
              subscriptionId: sub.id as string,
              priceId,
              defaultPaymentMethod: sub.default_payment_method as unknown,
              restaurantId: resolvedId,
              lookupRestaurant: async (id) => {
                const { data } = await supabase
                  .from("restaurants")
                  .select("name, slug, country_code")
                  .eq("id", id)
                  .maybeSingle();
                return data;
              },
              audit: (meta) =>
                auditLog(resolvedId, "price_arbitrage_review", previousStatus, status, meta),
            });
          }

          // In-app notification for plan changes
          if (resolvedId && plan && previousStatus !== status) {
            createDashboardNotification({
              restaurantId: resolvedId,
              type: "subscription",
              title:
                status === "active"
                  ? `Plan ${plan.id.charAt(0).toUpperCase() + plan.id.slice(1)} activado`
                  : status === "past_due"
                    ? "Pago vencido — actualiza tu método de pago"
                    : `Suscripción actualizada`,
              actionUrl: "/app/billing",
              metadata: { plan_id: plan.id, status },
            }).catch(() => {});

            // Telegram alert to the operator on the meaningful transitions.
            if (status === "active" || status === "past_due") {
              const { data: restRow } = await supabase
                .from("restaurants")
                .select("name, slug")
                .eq("id", resolvedId)
                .maybeSingle();
              const who = restRow
                ? `${restRow.name} (${restRow.slug})`
                : resolvedId;
              // Keyed per restaurant so two different customers converting minutes
              // apart both get through — these are the pushes worth waking up for,
              // and they only fire on a real status transition anyway.
              if (status === "active") {
                void sendTelegramAlert(
                  `<b>Nueva suscripción</b>\n${who} → plan ${plan.id}`,
                  "info",
                  `sub-active:${resolvedId}`,
                );
              } else {
                void sendTelegramAlert(
                  `<b>Pago fallido</b>\n${who} entró en past_due (plan ${plan.id})`,
                  "warn",
                  `sub-pastdue:${resolvedId}`,
                );
                await notifyAdminsOfSubscription(supabase, resolvedId, sub.id as string, {
                  kind: "payment_failed",
                  key: `sub-pastdue:${sub.id as string}`,
                });
              }
            }
          }

          // Auto-seed style anchors only on first transition to Pro/Business (not every webhook update)
          if (
            resolvedId &&
            ["pro", "business"].includes(plan?.id ?? "") &&
            ["active", "trialing"].includes(status) &&
            previousStatus !== status
          ) {
            try {
              const { seedStyleAnchors } =
                await import("@/lib/seed-style-anchors");
              seedStyleAnchors(supabase, resolvedId).catch(() => {});
            } catch {
              /* non-blocking — anchor seeding never blocks the webhook response */
            }
          }

          break;
        }

        case "customer.subscription.deleted": {
          const sub = event.data.object as any;
          const restaurantId = sub.metadata?.restaurant_id;
          const customerId = sub.customer as string;
          const resolvedId = await resolveRestaurantId(
            restaurantId,
            customerId,
          );

          let previousStatus: string | null = null;
          if (resolvedId) {
            const { data: prevSub } = await supabase
              .from("subscriptions")
              .select("status")
              .eq("restaurant_id", resolvedId)
              .maybeSingle();
            previousStatus = prevSub?.status ?? null;
          }

          // Prefer Stripe's own canceled_at / ended_at over the webhook receipt time
          const stripeCanceledAt = sub.canceled_at
            ? new Date(sub.canceled_at * 1000).toISOString()
            : sub.ended_at
              ? new Date(sub.ended_at * 1000).toISOString()
              : new Date().toISOString();

          // Do NOT set plan_id here — 'free' is never stored in DB.
          // getEffectivePlanId() infers free when there's no active subscription.
          const updateData = {
            status: "canceled",
            stripe_subscription_id: null,
            canceled_at: stripeCanceledAt,
            updated_at: new Date().toISOString(),
          };

          let dbError;
          let matched: number | null = null;
          if (restaurantId) {
            const r = await supabase
              .from("subscriptions")
              .update(updateData, { count: "exact" })
              .eq("restaurant_id", restaurantId);
            dbError = r.error;
            matched = r.count;
          } else {
            const r = await supabase
              .from("subscriptions")
              .update(updateData, { count: "exact" })
              .eq("stripe_customer_id", customerId);
            dbError = r.error;
            matched = r.count;
          }

          // Unlike the created/updated case, a no-match here is benign: there is
          // no row to mark canceled, and the restaurant already has no plan.
          // Log it (it means our records diverged from Stripe) but answer 200 —
          // making Stripe retry forever would not create the missing row.
          if (!dbError && matched === 0) {
            logger.warn("subscription.deleted matched no row", {
              stripeSubscriptionId: sub.id,
              restaurantId: restaurantId ?? null,
              customerId,
            });
          }

          if (dbError) {
            logger.error("DB update failed for subscription.deleted", {
              error: dbError.message,
            });
            captureError(new Error(dbError.message), {
              route: "/api/billing/webhook",
              restaurantId: resolvedId ?? undefined,
            });
            // Throw, don't return: the catch below deletes the claim row so
            // Stripe's retry re-processes instead of being skipped as duplicate.
            throw new RetryableWebhookError(dbError.message);
          }

          await auditLog(
            resolvedId,
            "webhook_subscription_deleted",
            previousStatus,
            "canceled",
          );

          if (resolvedId) {
            createDashboardNotification({
              restaurantId: resolvedId,
              type: "subscription",
              title: "Tu plan fue cancelado",
              actionUrl: "/app/billing",
              metadata: { status: "canceled" },
            }).catch(() => {});

            const deletedPriceId = sub.items?.data?.[0]?.price?.id as string | undefined;
            const wasPro = deletedPriceId ? getPlanByStripePrice(deletedPriceId)?.id === "pro" : false;
            const ownerEmail = wasPro ? emailForSubscriptionDeleted(previousStatus, sub.id as string) : null;
            if (ownerEmail) await sendSubscriptionEmail(supabase, resolvedId, ownerEmail);
            // A MENIUS le avisa también si venía de un pago fallido (al dueño ahí
            // le escribe el cron de dunning, no este correo).
            if (wasPro && previousStatus && previousStatus !== "canceled") {
              await notifyAdminsOfSubscription(supabase, resolvedId, sub.id as string, {
                kind: "ended",
                key: `sub-ended:${sub.id as string}`,
              });
            }
          }
          break;
        }

        case "customer.subscription.trial_will_end": {
          // El aviso de fin de prueba lo manda SOLO el cron diario
          // (cron/trial-ending-reminders), con la versión correcta para quien
          // ya se suscribió. Antes este webhook mandaba otro igual: llegaban
          // dos, al email de login en vez de notification_email, se marcaba
          // como enviado aunque fallara, y le decía "suscríbete" a quien ya
          // estaba suscrito.
          break;
        }

        case "invoice.payment_failed": {
          const invoice = event.data.object as any;
          const customerId = invoice.customer as string;

          if (customerId) {
            const resolvedId = await resolveRestaurantId(null, customerId);

            // Only stamp past_due_since on the FIRST transition into past_due, so the
            // 7-day grace window is measured from the first failure — not reset on
            // every Stripe Smart Retry that fails again.
            const { data: curSub } = await supabase
              .from("subscriptions")
              .select("status, past_due_since")
              .eq("stripe_customer_id", customerId)
              .maybeSingle();

            const updatePayload: Record<string, unknown> = {
              status: "past_due",
              updated_at: new Date().toISOString(),
            };
            if (!curSub?.past_due_since) {
              // First failure of this dunning cycle — stamp the clock and reset the
              // email sequence so the /api/cron/dunning run starts fresh from stage 1.
              updatePayload.past_due_since = new Date().toISOString();
              updatePayload.dunning_stage = 0;
            }

            const { error: dbError, count: matched } = await supabase
              .from("subscriptions")
              .update(updatePayload, { count: "exact" })
              .eq("stripe_customer_id", customerId);

            // No match means we failed to record the failure: the restaurant
            // stopped paying but keeps full access, and dunning never starts
            // because past_due_since was never stamped. Retry.
            if (!dbError && matched === 0) {
              logger.error("invoice.payment_failed matched no row — past_due not recorded", {
                invoiceId: invoice.id,
                customerId,
              });
              captureError(
                new Error(
                  `invoice.payment_failed ${invoice.id} matched no subscription row (customer ${customerId})`,
                ),
                {
                  route: "/api/billing/webhook",
                  restaurantId: resolvedId ?? undefined,
                },
              );
              throw new RetryableWebhookError(
                `invoice.payment_failed ${invoice.id} matched no subscription row`,
              );
            }

            if (dbError) {
              logger.error("DB update failed for invoice.payment_failed", {
                error: dbError.message,
              });
              captureError(new Error(dbError.message), {
                route: "/api/billing/webhook",
                restaurantId: resolvedId ?? undefined,
              });
              // Throw, don't return: the catch below deletes the claim row so
            // Stripe's retry re-processes instead of being skipped as duplicate.
            throw new RetryableWebhookError(dbError.message);
            }
            await auditLog(
              resolvedId,
              "webhook_payment_failed",
              null,
              "past_due",
              { invoice_id: invoice.id },
            );

            if (resolvedId) {
              createDashboardNotification({
                restaurantId: resolvedId,
                type: "subscription",
                title: "Pago fallido — actualiza tu tarjeta",
                actionUrl: "/app/billing",
                metadata: { invoice_id: invoice.id },
              }).catch(() => {});
            }
          }
          break;
        }

        case "invoice.paid": {
          const invoice = event.data.object as any;
          const customerId = invoice.customer as string;
          // Basil moved this under invoice.parent.subscription_details; reading
          // the old path returned undefined, so this recovery path silently did
          // nothing and a restaurant that had just paid stayed in past_due.
          const subId = getInvoiceSubscriptionId(invoice);

          // A $0 invoice is not a payment: subscribing during the trial creates
          // one (billing_reason subscription_create) and it used to force the
          // row from 'trialing' to 'active' — Billing said "Active" and the
          // trial-ending reminder (which filters on 'trialing') never went out
          // until the hourly reconciliation fixed it (2026-12-16). The
          // customer.subscription.* events already carry the real status.
          if (!(Number(invoice.amount_paid) > 0)) {
            logger.info("invoice.paid for $0 — status left to subscription events", {
              invoiceId: invoice.id,
              billingReason: invoice.billing_reason ?? null,
            });
            break;
          }

          if (customerId && subId) {
            const resolvedId = await resolveRestaurantId(null, customerId);
            const { error: dbError, count: matched } = await supabase
              .from("subscriptions")
              // Payment recovered — clear the grace-period clock and dunning sequence.
              .update(
                {
                  status: "active",
                  past_due_since: null,
                  dunning_stage: 0,
                  updated_at: new Date().toISOString(),
                },
                { count: "exact" },
              )
              .eq("stripe_customer_id", customerId)
              .eq("stripe_subscription_id", subId)
              // A canceled Stripe subscription never comes back (a new one gets a
              // new id), so a late or retried invoice.paid must not revive it.
              .neq("status", "canceled");

            if (!dbError && matched === 0) {
              const { data: canceledRow } = await supabase
                .from("subscriptions")
                .select("restaurant_id")
                .eq("stripe_subscription_id", subId)
                .eq("status", "canceled")
                .maybeSingle();
              if (canceledRow) {
                logger.info("invoice.paid for a canceled subscription — ignored", {
                  invoiceId: invoice.id,
                  stripeSubscriptionId: subId,
                });
                break;
              }

              // subscription.deleted nulls stripe_subscription_id, so the lookup
              // above misses most canceled rows and Stripe retried these for
              // days (menius-demo-repartidor, 2026-12-12). Ask Stripe instead:
              // a subscription it reports as ended can't be revived by this
              // invoice, so ack it. Any other state keeps the retry below.
              let stripeSubStatus: string | null = null;
              try {
                stripeSubStatus = (await stripe.subscriptions.retrieve(subId)).status;
              } catch (lookupErr) {
                logger.warn("invoice.paid: could not read subscription from Stripe", {
                  stripeSubscriptionId: subId,
                  error: lookupErr instanceof Error ? lookupErr.message : String(lookupErr),
                });
              }
              if (stripeSubStatus === "canceled" || stripeSubStatus === "incomplete_expired") {
                logger.info("invoice.paid for a subscription Stripe reports ended — ignored", {
                  invoiceId: invoice.id,
                  stripeSubscriptionId: subId,
                  stripeStatus: stripeSubStatus,
                });
                break;
              }
            }

            // The worst no-match of the four: this update needs BOTH ids to
            // line up, and when it silently matches nothing the restaurant has
            // PAID but stays past_due — so /api/cron/dunning keeps mailing
            // "your payment failed" to someone who just paid, and eventually
            // suspends them. 500 so Stripe retries.
            if (!dbError && matched === 0) {
              logger.error("invoice.paid matched no row — payer left in past_due", {
                invoiceId: invoice.id,
                customerId,
                stripeSubscriptionId: subId,
              });
              captureError(
                new Error(
                  `invoice.paid ${invoice.id} matched no subscription row (customer ${customerId}, sub ${subId})`,
                ),
                {
                  route: "/api/billing/webhook",
                  restaurantId: resolvedId ?? undefined,
                },
              );
              throw new RetryableWebhookError(
                `invoice.paid ${invoice.id} matched no subscription row`,
              );
            }

            if (dbError) {
              logger.error("DB update failed for invoice.paid", {
                error: dbError.message,
              });
              captureError(new Error(dbError.message), {
                route: "/api/billing/webhook",
                restaurantId: resolvedId ?? undefined,
              });
              // Throw, don't return: the catch below deletes the claim row so
            // Stripe's retry re-processes instead of being skipped as duplicate.
            throw new RetryableWebhookError(dbError.message);
            }
            await auditLog(
              resolvedId,
              "webhook_payment_succeeded",
              null,
              "active",
              { invoice_id: invoice.id },
            );
          }
          break;
        }
      }
    } catch (procErr) {
      // Release the claim so Stripe can retry this event
      await supabase
        .from("processed_webhook_events")
        .delete()
        .eq("event_id", eventId);
      throw procErr;
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    // Retryable failures already logged their specifics and reported to Sentry
    // at the throw site, with the invoice/subscription ids attached. Re-reporting
    // here would duplicate every one of them under a vaguer message.
    const retryable = err instanceof Error && err.name === "RetryableWebhookError";
    logger.error("Billing webhook error", {
      error: err instanceof Error ? err.message : String(err),
      retryable,
    });
    if (!retryable) {
      captureError(err, { route: "/api/billing/webhook" });
    }
    return NextResponse.json({ error: "Webhook error" }, { status: 500 });
  }
}

