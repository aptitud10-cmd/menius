export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createLogger } from "@/lib/logger";
import { captureWarning, captureError } from "@/lib/error-reporting";
import { getStripe, getSubscriptionPeriod, unixToIso } from "@/lib/stripe";
import { getPlanByStripePrice } from "@/lib/plans";

const logger = createLogger("billing-reconciliation");

export async function GET(request: NextRequest) {
  const auth = request.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();

  const results = {
    orphaned_fixed: 0,
    expired_trials_marked: 0,
    stripe_synced: 0,
    stripe_mismatches: 0,
    errors: 0,
  };

  try {
    // Step 1: Find restaurants without subscription records and create a canceled row (free tier, no trial)
    // Limit to 2000 to prevent unbounded memory usage; run more often if needed
    const { data: allRestaurants } = await supabase
      .from("restaurants")
      .select("id, created_at")
      .limit(2000);

    const now = new Date();

    if (allRestaurants) {
      const { data: allSubs } = await supabase
        .from("subscriptions")
        .select("restaurant_id")
        .limit(2000);

      const subSet = new Set((allSubs ?? []).map((s) => s.restaurant_id));
      for (const r of allRestaurants) {
        if (!subSet.has(r.id)) {
          const { error } = await supabase.from("subscriptions").upsert(
            {
              restaurant_id: r.id,
              plan_id: "starter",
              status: "canceled",
              current_period_end: now.toISOString(),
            },
            { onConflict: "restaurant_id", ignoreDuplicates: true },
          );

          if (!error) {
            results.orphaned_fixed++;
            logger.warn("Repaired orphaned restaurant", {
              restaurantId: r.id,
              status: "canceled",
            });
          } else {
            results.errors++;
            logger.error("Failed to repair orphan", {
              restaurantId: r.id,
              error: error.message,
            });
          }
        }
      }
    }

    // Step 2: Mark expired trials
    const nowIso = now.toISOString();
    const { data: expiredTrials } = await supabase
      .from("subscriptions")
      .select("id, restaurant_id, trial_end")
      .eq("status", "trialing")
      .lt("trial_end", nowIso)
      .is("stripe_subscription_id", null);

    if (expiredTrials) {
      for (const sub of expiredTrials) {
        const { error } = await supabase
          .from("subscriptions")
          .update({ status: "canceled", updated_at: nowIso })
          .eq("id", sub.id);

        if (!error) {
          results.expired_trials_marked++;
        } else {
          results.errors++;
        }
      }
    }

    // Step 3: Sync active Stripe subscriptions with DB
    const { data: stripeSubs } = await supabase
      .from("subscriptions")
      .select(
        "id, restaurant_id, stripe_subscription_id, status, plan_id, current_period_end, past_due_since, cancel_at",
      )
      .not("stripe_subscription_id", "is", null)
      .neq("stripe_subscription_id", "")
      .in("status", ["active", "past_due", "trialing"]);

    if (stripeSubs && stripeSubs.length > 0) {
      const stripe = getStripe();

      const syncOne = async (dbSub: (typeof stripeSubs)[number]) => {
        const stripeSub = (await stripe.subscriptions.retrieve(
          dbSub.stripe_subscription_id!,
        )) as any;
        let mismatch = false;
        const updates: Record<string, unknown> = { updated_at: nowIso };

        if (stripeSub.status !== dbSub.status) {
          const newStatus =
            stripeSub.status === "incomplete_expired"
              ? "canceled"
              : stripeSub.status;
          updates.status = newStatus;
          mismatch = true;

          // Without past_due_since the grace window has no start: check-plan
          // keeps the paid plan indefinitely and the dunning cron skips the row
          // (it filters on this column). A webhook lost mid-failure used to end
          // here — status corrected, restaurant delinquent and unbilled forever.
          if (newStatus === "past_due" && !dbSub.past_due_since) {
            updates.past_due_since = nowIso;
            updates.dunning_stage = 0;
          }
          // Recovered: clear the clock so a later failure starts a fresh window.
          if (
            (newStatus === "active" || newStatus === "trialing") &&
            dbSub.past_due_since
          ) {
            updates.past_due_since = null;
            updates.dunning_stage = 0;
          }
          if (newStatus === "canceled") {
            updates.canceled_at = nowIso;
          }
        }

        // Period moved onto sub.items[] in Basil; reading the old path returned
        // undefined and `new Date(undefined * 1000).toISOString()` threw
        // RangeError, aborting this sync before ANY write — including the status
        // fix above. Promise.allSettled swallowed it, so the whole Step 3 safety
        // net had never corrected a single drift.
        const { endIso: stripePeriodEnd } = getSubscriptionPeriod(stripeSub);
        // Postgres devuelve "+00:00" y Stripe ".000Z": comparar como fecha, si no
        // se reescribía (y avisaba a Sentry) cada hora sin diferencia real.
        if (stripePeriodEnd && (!dbSub.current_period_end || new Date(dbSub.current_period_end).toISOString() !== stripePeriodEnd)) {
          updates.current_period_end = stripePeriodEnd;
          mismatch = true;
        }

        // Cancelación programada (cancel_at, o cancel_at_period_end en el modo
        // clásico): si el webhook se perdió, Billing seguiría diciendo "primer
        // cobro el día X" a quien ya canceló y el aviso de fin de prueba saldría.
        const stripeCancelAt: string | null = stripeSub.cancel_at
          ? unixToIso(stripeSub.cancel_at)
          : stripeSub.cancel_at_period_end
            ? stripePeriodEnd ?? null
            : null;
        const dbCancelAt = dbSub.cancel_at ? new Date(dbSub.cancel_at).toISOString() : null;
        if (stripeCancelAt !== dbCancelAt) {
          updates.cancel_at = stripeCancelAt;
          mismatch = true;
        }

        const priceId = stripeSub.items?.data?.[0]?.price?.id;
        const stripePlan = priceId ? getPlanByStripePrice(priceId) : null;
        if (stripePlan && stripePlan.id !== dbSub.plan_id) {
          updates.plan_id = stripePlan.id;
          mismatch = true;
        }

        if (mismatch) {
          await supabase
            .from("subscriptions")
            .update(updates)
            .eq("id", dbSub.id);
          await supabase
            .from("subscription_audit_log")
            .insert({
              restaurant_id: dbSub.restaurant_id,
              action: "reconciliation_sync",
              old_status: dbSub.status,
              new_status: updates.status ?? dbSub.status,
              metadata: { source: "cron", updates },
            })
            .then(() => {});
          logger.warn("Fixed Stripe mismatch", {
            restaurantId: dbSub.restaurant_id,
            dbStatus: dbSub.status,
            stripeStatus: stripeSub.status,
          });
          return { mismatch: true };
        }
        return { mismatch: false };
      };

      // Process in chunks of 10 to avoid Stripe rate-limit bursts (100 req/s)
      const CHUNK_SIZE = 10;
      for (let i = 0; i < stripeSubs.length; i += CHUNK_SIZE) {
        const chunk = stripeSubs.slice(i, i + CHUNK_SIZE);
        const chunkResults = await Promise.allSettled(chunk.map(syncOne));
        for (const result of chunkResults) {
          if (result.status === "fulfilled") {
            results.stripe_synced++;
            if (result.value.mismatch) results.stripe_mismatches++;
          } else {
            results.errors++;
            logger.error("Stripe sync error", {
              error:
                result.reason instanceof Error
                  ? result.reason.message
                  : String(result.reason),
            });
          }
        }
      }
    }

    if (results.orphaned_fixed > 0 || results.stripe_mismatches > 0) {
      captureWarning("Billing reconciliation found anomalies", {
        route: "/api/cron/billing-reconciliation",
        ...results,
      });
    }

    logger.info("Reconciliation complete", results);
    return NextResponse.json({ ok: true, results });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Reconciliation failed", { error: message });
    captureError(err, { route: "/api/cron/billing-reconciliation" });
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
