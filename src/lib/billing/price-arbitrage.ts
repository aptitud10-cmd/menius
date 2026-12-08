import type Stripe from "stripe";
import { createLogger } from "@/lib/logger";
import { captureWarning } from "@/lib/error-reporting";
import { sendTelegramAlert } from "@/lib/notifications/telegram";
import { isDiscountedRegion, regionForStripePrice } from "@/lib/pricing-regions";

const logger = createLogger("billing-price-arbitrage");

/** País de la tarjeta por defecto de la suscripción, o null. A lo sumo un retrieve. */
export async function cardCountryOf(
  stripe: Pick<Stripe, "paymentMethods">,
  defaultPaymentMethod: unknown,
): Promise<string | null> {
  if (defaultPaymentMethod && typeof defaultPaymentMethod === "object") {
    const card = (defaultPaymentMethod as { card?: { country?: string | null } | null }).card;
    return card?.country ?? null;
  }
  if (typeof defaultPaymentMethod === "string" && defaultPaymentMethod) {
    const pm = await stripe.paymentMethods.retrieve(defaultPaymentMethod);
    return pm.card?.country ?? null;
  }
  return null;
}

/**
 * Precio de nivel C/D (LatAm) con tarjeta emitida en EE. UU.: posible restaurante
 * de EE. UU. que se declaró de otro país para pagar menos. Avisa al operador
 * (log + Sentry warning + Telegram + audit log) para revisión manual. No bloquea
 * ni cambia nada, y cualquier error queda en un warn.
 */
export async function flagPriceArbitrage(p: {
  stripe: Pick<Stripe, "paymentMethods">;
  subscriptionId: string;
  priceId: string;
  defaultPaymentMethod: unknown;
  restaurantId: string | null;
  lookupRestaurant: (id: string) => Promise<{ name: string; slug: string; country_code: string | null } | null>;
  audit: (meta: Record<string, unknown>) => Promise<void>;
}): Promise<void> {
  try {
    const regional = regionForStripePrice(p.priceId);
    if (!regional || !isDiscountedRegion(regional.region)) return;
    const cardCountry = await cardCountryOf(p.stripe, p.defaultPaymentMethod);
    if (cardCountry !== "US") return;

    const rest = p.restaurantId ? await p.lookupRestaurant(p.restaurantId) : null;
    const who = rest ? `${rest.name} (${rest.slug})` : (p.restaurantId ?? p.subscriptionId);
    const details = {
      subscriptionId: p.subscriptionId,
      restaurantId: p.restaurantId,
      region: regional.region,
      interval: regional.interval,
      cardCountry,
      restaurantCountry: rest?.country_code ?? null,
    };
    logger.warn("Price arbitrage: discounted region paid with a US card", details);
    captureWarning("Price arbitrage: discounted region paid with a US card", {
      ...details,
      route: "/api/billing/webhook",
      restaurantId: p.restaurantId ?? undefined,
    });
    void sendTelegramAlert(
      `<b>Revisar precio regional</b>
${who}: precio ${regional.region} (${regional.interval}) pagado con tarjeta de EE. UU. País del restaurante: ${rest?.country_code ?? "?"}. Suscripción ${p.subscriptionId}.`,
      "warn",
      `price-arbitrage:${p.subscriptionId}`,
    );
    await p.audit({ price_arbitrage: details });
  } catch (err) {
    logger.warn("Price arbitrage check failed", {
      subscriptionId: p.subscriptionId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
