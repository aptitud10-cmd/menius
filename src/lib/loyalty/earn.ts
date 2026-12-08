import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/notifications/email";
import { createLogger } from "@/lib/logger";

const logger = createLogger("loyalty-earn");

/**
 * Earn loyalty points for a customer when an order is completed.
 * Called after order status becomes 'delivered' or 'completed'.
 * Non-blocking — all errors are caught internally.
 */
export async function earnLoyaltyPoints({
  restaurantId,
  customerName,
  customerPhone,
  customerEmail,
  orderTotal,
  orderId,
}: {
  restaurantId: string;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  orderTotal: number;
  orderId: string;
}) {
  try {
    const adminDb = createAdminClient();

    // Check if loyalty is enabled for this restaurant
    const { data: config } = await adminDb
      .from("loyalty_config")
      .select("enabled, points_per_peso, welcome_points")
      .eq("restaurant_id", restaurantId)
      .maybeSingle();

    if (!config?.enabled) return;

    const pointsPerPeso = Number(config.points_per_peso) || 1;
    const earnedPoints = Math.floor(orderTotal * pointsPerPeso);
    if (earnedPoints <= 0) return;

    // Require at least a phone or email to identify the customer
    if (!customerPhone && !customerEmail) return;

    // Prevent double-earn: check if points already credited for this order.
    // MUST filter by type — a 'redeem' row for the same order is expected
    // (customer paid with points) and must not block the earn. Without the
    // type filter, any customer who redeemed once never earned again.
    const { data: existing } = await adminDb
      .from("loyalty_transactions")
      .select("id")
      .eq("restaurant_id", restaurantId)
      .eq("order_id", orderId)
      .eq("type", "earn")
      .maybeSingle();

    if (existing) return; // Already credited

    // Find existing loyalty account (phone first, then email)
    let accountId: string | null = null;
    let currentPoints = 0;
    let currentLifetime = 0;

    if (customerPhone) {
      const { data: acct } = await adminDb
        .from("loyalty_accounts")
        .select("id, points, lifetime_points")
        .eq("restaurant_id", restaurantId)
        .eq("customer_phone", customerPhone)
        .maybeSingle();
      if (acct) {
        accountId = acct.id;
        currentPoints = acct.points;
        currentLifetime = acct.lifetime_points;
      }
    }

    if (!accountId && customerEmail) {
      const { data: acct } = await adminDb
        .from("loyalty_accounts")
        .select("id, points, lifetime_points")
        .eq("restaurant_id", restaurantId)
        .eq("customer_email", customerEmail)
        .maybeSingle();
      if (acct) {
        accountId = acct.id;
        currentPoints = acct.points;
        currentLifetime = acct.lifetime_points;
      }
    }

    if (!accountId) {
      // Create new account — phone is required by DB constraint.
      // Starts at 0: the earn is credited below, after the transaction row
      // claims this order (same path as an existing account).
      if (!customerPhone) return;

      const { data: newAcct, error: createErr } = await adminDb
        .from("loyalty_accounts")
        .insert({
          restaurant_id: restaurantId,
          customer_name: customerName,
          customer_phone: customerPhone,
          customer_email: customerEmail || null,
          points: 0,
          lifetime_points: 0,
        })
        .select("id")
        .single();

      if (createErr || !newAcct) return;
      accountId = newAcct.id;

      // Puntos de bienvenida (loyalty_config.welcome_points): solo al crear la
      // cuenta. UNIQUE (restaurant_id, customer_phone) garantiza que se crea una
      // sola vez, así que la bienvenida también se da una sola vez. RPC atómica:
      // suma al saldo y deja la fila 'welcome' en el historial.
      const welcomePoints = Math.max(0, Math.floor(Number(config.welcome_points) || 0));
      if (welcomePoints > 0) {
        const { error: welcomeErr } = await adminDb.rpc("adjust_loyalty_points", {
          p_account_id: accountId,
          p_restaurant_id: restaurantId,
          p_points: welcomePoints,
          p_type: "welcome",
          p_description: "Welcome bonus",
        });
        if (welcomeErr) {
          logger.error("welcome points failed", { restaurantId, accountId, error: welcomeErr.message });
        }
      }
    }

    if (!accountId) return;

    // Record transaction FIRST — the unique index loyalty_tx_earn_once
    // (restaurant_id, order_id WHERE type='earn') claims the order, so two
    // concurrent calls (Counter + cron) can't both add the points.
    const { error: txErr } = await adminDb.from("loyalty_transactions").insert({
      restaurant_id: restaurantId,
      account_id: accountId,
      order_id: orderId,
      type: "earn",
      points: earnedPoints,
      description: `Auto-earn: order #${orderId.slice(-6).toUpperCase()}`,
    });

    if (txErr) {
      // 23505 = unique_violation: already credited by a concurrent call
      if (txErr.code === "23505") return;
      throw txErr;
    }

    // Saldo fresco (la bienvenida pudo haberlo cambiado recién) y suma.
    const { data: fresh } = await adminDb
      .from("loyalty_accounts")
      .select("points, lifetime_points")
      .eq("id", accountId)
      .maybeSingle();
    if (fresh) {
      currentPoints = fresh.points;
      currentLifetime = fresh.lifetime_points;
    }
    const { error: updErr } = await adminDb
      .from("loyalty_accounts")
      .update({
        points: currentPoints + earnedPoints,
        lifetime_points: currentLifetime + earnedPoints,
        updated_at: new Date().toISOString(),
      })
      .eq("id", accountId);
    if (updErr) {
      logger.error("earn balance update failed", { restaurantId, orderId, accountId, error: updErr.message });
      return;
    }

    // Notify customer via email — non-blocking, best-effort
    if (customerEmail) {
      const newBalance = currentPoints + earnedPoints;

      const { data: restaurant } = await adminDb
        .from("restaurants")
        .select("name, locale")
        .eq("id", restaurantId)
        .maybeSingle();

      // Email al cliente de la tienda: va en el idioma de la tienda, no del panel.
      const lang: EarnEmailLang = restaurant?.locale === "en" ? "en" : "es";
      const restaurantName =
        restaurant?.name ?? (lang === "en" ? "your restaurant" : "tu restaurante");

      const html = buildLoyaltyEarnEmail({
        customerName,
        restaurantName,
        earnedPoints,
        newBalance,
        lang,
      });
      sendEmail({
        to: customerEmail,
        from: `${restaurantName} <noreply@menius.app>`,
        subject:
          lang === "en"
            ? `+${earnedPoints} points at ${restaurantName} 🎉`
            : `+${earnedPoints} puntos en ${restaurantName} 🎉`,
        html,
      }).catch(() => {});
    }
  } catch (err) {
    // Non-critical — never throw
    logger.error("earn failed", { restaurantId, orderId, error: err instanceof Error ? err.message : String(err) });
  }
}

type EarnEmailLang = "es" | "en";

const EARN_EMAIL_COPY: Record<EarnEmailLang, {
  title: string;
  hello: string;
  thanks: string;
  credited: string;
  earned: string;
  balance: string;
  points: string;
}> = {
  es: {
    title: "¡Ganaste puntos!",
    hello: "Hola",
    thanks: "Gracias por tu compra en",
    credited: "Acreditamos:",
    earned: "puntos ganados",
    balance: "Tu saldo total:",
    points: "puntos",
  },
  en: {
    title: "You earned points!",
    hello: "Hi",
    thanks: "Thanks for your order at",
    credited: "Here's what you earned:",
    earned: "points earned",
    balance: "Your total balance:",
    points: "points",
  },
};

function buildLoyaltyEarnEmail({
  customerName,
  restaurantName,
  earnedPoints,
  newBalance,
  lang,
}: {
  customerName: string;
  restaurantName: string;
  earnedPoints: number;
  newBalance: number;
  lang: EarnEmailLang;
}): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const c = EARN_EMAIL_COPY[lang];
  return `<!DOCTYPE html>
<html lang="${lang}">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px">
<tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
  <tr><td style="background:#10b981;padding:28px 32px;text-align:center">
    <p style="margin:0;font-size:36px">🎉</p>
    <p style="margin:8px 0 0;color:#fff;font-size:22px;font-weight:700">${c.title}</p>
  </td></tr>
  <tr><td style="padding:32px">
    <p style="margin:0 0 16px;font-size:15px;color:#374151">${c.hello} <strong>${esc(customerName)}</strong>,</p>
    <p style="margin:0 0 24px;font-size:15px;color:#374151">${c.thanks} <strong>${esc(restaurantName)}</strong>. ${c.credited}</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px">
      <tr>
        <td style="background:#ecfdf5;border-radius:10px;padding:20px;text-align:center">
          <p style="margin:0;font-size:40px;font-weight:800;color:#10b981">+${earnedPoints}</p>
          <p style="margin:4px 0 0;font-size:13px;color:#6b7280">${c.earned}</p>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:14px;color:#6b7280;text-align:center">
      ${c.balance} <strong style="color:#111827">${newBalance} ${c.points}</strong>
    </p>
  </td></tr>
  <tr><td style="padding:0 32px 28px;text-align:center">
    <p style="margin:0;font-size:12px;color:#9ca3af">Powered by <a href="https://menius.app" style="color:#9ca3af">MENIUS</a></p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
