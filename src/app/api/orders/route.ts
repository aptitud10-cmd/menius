export const dynamic = "force-dynamic";

import { afterResponse } from "@/lib/server/after-response";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicOrderSchema } from "@/lib/validations";
import { NextRequest, NextResponse } from "next/server";
import {
  notifyNewOrder,
  notifyStatusChange,
} from "@/lib/notifications/order-notifications";
import { sendEmail } from "@/lib/notifications/email";
import { checkRateLimitAsync, getClientIP } from "@/lib/rate-limit";
import { verifyOrderToken } from "@/lib/order-token";
import { sanitizeText, sanitizeEmail, sanitizeMultiline } from "@/lib/sanitize";
import { createLogger } from "@/lib/logger";
import { captureError } from "@/lib/error-reporting";
import { getStripe } from "@/lib/stripe";
import { payHostedCheckout } from "@/lib/payments/in-store";
import { checkoutBranding, checkoutLineName, createBrandedCheckoutSession } from "@/lib/payments/checkout-branding";
import {
  computeUnitPrice,
  canonicalizeModifiers,
  computeOrderTotals,
  isFreeTierPlan,
  tipAllowedFor,
  utensilsRequested,
} from "@/lib/order-pricing";
import { buildModLines, withTitle, type LineGroup, type LineSelection } from "@/lib/modifier-lines";
import { dependencyIds } from "@/lib/conditional-modifiers";
import { isOptionAvailableAt, optionHoursLabel } from "@/lib/option-hours";
import { linkedOptionState, linkedProductIds, type LinkedProductState } from "@/lib/linked-options";
import { formatPrice } from "@/lib/utils";
import { isOpenAt, inTimeZone, hasSchedule, validScheduledFor, requiredNoticeHours, meetsNotice, type OperatingHours, type SpecialHours } from "@/lib/orders/business-hours";
import { haversineKm } from "@/lib/utils/eta";
import { onlinePaymentsAllowedByPlan } from "@/lib/payments/online-ready";
import { tipEnabledFor } from "@/lib/tip-settings";

const logger = createLogger("orders");

interface OrderRestaurantRow {
  id: string;
  slug: string;
  name: string;
  delivery_fee: number | null;
  delivery_radius_km: number | null;
  delivery_min_order: number | null;
  latitude: number | null;
  longitude: number | null;
  currency: string | null;
  locale: string | null;
  notification_email: string | null;
  notification_whatsapp: string | null;
  notifications_enabled: boolean | null;
  orders_paused_until: string | null;
  operating_hours: Record<
    string,
    { open: string; close: string; closed?: boolean }
  > | null;
  special_hours: SpecialHours | null;
  timezone: string | null;
  tax_rate: number | null;
  tax_included: boolean | null;
  tax_label: string | null;
  order_types_enabled: string[] | null;
  tip_settings: unknown;
  payment_methods_enabled: string[] | null;
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request);
    const { allowed } = await checkRateLimitAsync(`order:${ip}`, {
      limit: 10,
      windowSec: 60,
    });
    if (!allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again in a minute." },
        {
          status: 429,
          headers: { "Retry-After": "60", "X-RateLimit-Remaining": "0" },
        },
      );
    }

    // Idempotency key — prevent duplicate orders on network retry
    const rawIdempotencyKey =
      request.headers.get("Idempotency-Key")?.trim() || null;
    // Reject suspiciously long keys before touching the DB (max 128 chars is generous for UUIDs)
    if (rawIdempotencyKey && rawIdempotencyKey.length > 128) {
      return NextResponse.json(
        { error: "Idempotency-Key too long (max 128 chars)" },
        { status: 400 },
      );
    }
    const idempotencyKey = rawIdempotencyKey;
    if (idempotencyKey) {
      const adminDb = createAdminClient();
      const { data: existing } = await adminDb
        .from("orders")
        .select("id, order_number, total, status, customer_token")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (existing) {
        return NextResponse.json(
          {
            order_id: existing.id,
            order_number: existing.order_number,
            total: existing.total,
            // Mismo token que la respuesta normal: sin él, el reintento que
            // recupera el pedido llevaba a un seguimiento recortado (sin
            // "I'm here", mapa ni instrucciones). La key solo la tiene quien
            // creó el pedido.
            tracking_token: existing.customer_token ?? undefined,
            idempotent: true,
          },
          { status: 200 },
        );
      }
    }

    const body = await request.json();
    // Idioma que eligió el cliente en el menú. Si el pedido llega sin él
    // (otra app o integración), los avisos usan el idioma del restaurante.
    const sentLocale: "es" | "en" | null = body.locale === "en" || body.locale === "es" ? body.locale : null;
    const bodyLocale: string = sentLocale ?? "es";
    const bodyEn = bodyLocale === "en";

    // Honeypot — bots typically fill hidden fields; real users never see this field
    if (body._hp && String(body._hp).length > 0) {
      // Silently discard — return a fake success so bots don't retry
      logger.warn("Honeypot triggered", { ip });
      return NextResponse.json({
        order_id: `blocked-${Date.now()}`,
        order_number: "SPAM",
      });
    }

    // Page token — verify the request originated from a real browser session
    const restaurant_id_raw: string = String(body.restaurant_id ?? "");
    if (!verifyOrderToken(body._ot, restaurant_id_raw)) {
      logger.warn("Invalid order token", {
        ip,
        restaurant_id: restaurant_id_raw,
      });
      return NextResponse.json(
        {
          error: bodyEn
            ? "Session expired. Please reload the page."
            : "Sesión expirada. Recarga la página.",
        },
        { status: 403 },
      );
    }

    // Sanitize all user-facing text inputs
    const restaurant_id = body.restaurant_id;
    const customer_name = sanitizeText(body.customer_name, 100);
    const customer_email = sanitizeEmail(body.customer_email);
    // Casilla "Quiero recibir ofertas" del checkout (destildada por defecto): solo `true` cuenta.
    const marketing_opt_in = body.marketing_opt_in === true;
    const customer_phone = sanitizeText(body.customer_phone, 20);
    const notes = sanitizeMultiline(body.notes, 500);
    const items = body.items;
    const promo_code = sanitizeText(body.promo_code, 50);
    const loyalty_points_redeemed = Number(body.loyalty_points_redeemed) || 0;
    const UUID_RE =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const loyalty_account_id =
      typeof body.loyalty_account_id === "string" &&
      UUID_RE.test(body.loyalty_account_id)
        ? body.loyalty_account_id
        : null;
    const order_type = sanitizeText(body.order_type, 20);
    const payment_method = sanitizeText(body.payment_method, 20);
    const delivery_address = sanitizeMultiline(body.delivery_address, 300);
    // Destination coords from the checkout's Places selection. Optional — manual
    // (non-autocomplete) addresses arrive without them and skip the radius check.
    // typeof guard first: Number(null) is 0, which would silently become a valid
    // coordinate (0,0) and falsely reject the order as out of range.
    const deliveryLat: number | null =
      typeof body.delivery_lat === "number" &&
      Number.isFinite(body.delivery_lat) &&
      Math.abs(body.delivery_lat) <= 90
        ? body.delivery_lat
        : null;
    const deliveryLng: number | null =
      typeof body.delivery_lng === "number" &&
      Number.isFinite(body.delivery_lng) &&
      Math.abs(body.delivery_lng) <= 180
        ? body.delivery_lng
        : null;
    const table_name = sanitizeText(body.table_name, 50);

    if (
      !restaurant_id ||
      (!String(restaurant_id).startsWith("demo") &&
        !UUID_RE.test(String(restaurant_id)))
    ) {
      return NextResponse.json(
        { error: "Invalid restaurant_id" },
        { status: 400 },
      );
    }

    if (String(restaurant_id).startsWith("demo")) {
      if (!customer_name || (!customer_phone && order_type !== "dine_in")) {
        return NextResponse.json(
          {
            error: bodyEn
              ? "Name and phone required"
              : "Nombre y teléfono requeridos",
          },
          { status: 400 },
        );
      }
      const demoNum = `DEMO-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      return NextResponse.json({
        order_id: `demo-order-${Date.now()}`,
        order_number: demoNum,
      });
    }

    const parsed = publicOrderSchema.safeParse({
      customer_name,
      customer_phone,
      customer_email,
      order_type,
      payment_method,
      notes,
      items,
      tip_amount:
        body.tip_amount !== undefined ? Number(body.tip_amount) : undefined,
    });
    if (!parsed.success) {
      logger.warn("Order validation failed", {
        errors: parsed.error.issues,
        restaurant_id,
      });
      // Mensaje en el idioma del cliente (antes salía el texto de Zod en
      // español también en tiendas en inglés) y, si es un dato de contacto,
      // con código para que el checkout ofrezca "Edit contact".
      const field = String(parsed.error.issues[0].path[0] ?? "");
      const enMsg = sentLocale === "en";
      const contactMsg: Record<string, [string, string]> = {
        customer_name: ["Please enter your name.", "Escribe tu nombre."],
        customer_phone: ["Please enter a valid phone number.", "Escribe un teléfono válido."],
        customer_email: ["That email doesn't look right. Check it or leave it blank.", "Ese email no parece correcto. Revísalo o déjalo vacío."],
      };
      if (contactMsg[field]) {
        return NextResponse.json(
          { error: contactMsg[field][enMsg ? 0 : 1], code: "INVALID_CONTACT" },
          { status: 400 },
        );
      }
      return NextResponse.json(
        {
          error: enMsg
            ? "Something in your order isn't valid. Please review your cart."
            : "Algo de tu pedido no es válido. Revisa tu carrito.",
        },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const adminDb = createAdminClient();

    const { data: restaurant, error: restaurantDbError } = await adminDb
      .from("restaurants")
      .select(
        "id, slug, delivery_fee, delivery_radius_km, delivery_min_order, latitude, longitude, name, currency, locale, notification_email, notification_whatsapp, notifications_enabled, orders_paused_until, operating_hours, special_hours, timezone, tax_rate, tax_included, tax_label, order_types_enabled, payment_methods_enabled, tip_settings",
      )
      .eq("id", restaurant_id)
      .eq("is_active", true)
      .maybeSingle<OrderRestaurantRow>();

    if (restaurantDbError) {
      logger.error("Restaurant DB query failed", {
        restaurant_id,
        error: restaurantDbError.message,
      });
    }
    const customerLocale: string = sentLocale ?? (restaurant?.locale === "en" ? "en" : "es");
    if (!restaurant) {
      return NextResponse.json(
        {
          error: bodyEn ? "Restaurant not found" : "Restaurante no encontrado",
        },
        { status: 404 },
      );
    }

    // Diner-facing messages follow the language the diner ordered in (body
    // `locale`), falling back to the restaurant's.
    const en = customerLocale === "en";

    // Validate order_type is enabled for this restaurant
    const orderTypesEnabled = restaurant.order_types_enabled;
    if (
      orderTypesEnabled &&
      orderTypesEnabled.length > 0 &&
      !orderTypesEnabled.includes(order_type)
    ) {
      return NextResponse.json(
        {
          error: en
            ? "This order type is not available at this restaurant."
            : "Este tipo de pedido no está disponible en este restaurante.",
        },
        { status: 400 },
      );
    }

    // Método de pago habilitado por el restaurante (antes solo lo filtraba el
    // checkout: por API se podía pedir "efectivo" en una tienda solo online).
    // Apple/Google Pay (wallet) es un cobro online.
    const methodsEnabled = restaurant.payment_methods_enabled?.length ? restaurant.payment_methods_enabled : ["cash"];
    const methodNeeded = parsed.data.payment_method === "wallet" ? "online" : parsed.data.payment_method;
    if (!methodsEnabled.includes(methodNeeded)) {
      return NextResponse.json(
        {
          error: en
            ? "This payment method is not available at this restaurant."
            : "Este método de pago no está disponible en este restaurante.",
        },
        { status: 400 },
      );
    }

    // Cliente marcado (un pedido anterior que no recibió o no pagó): si el
    // restaurante puede cobrar con tarjeta, este pedido se paga online. Si no
    // puede (sin Stripe, o un plan sin pagos online), pasa igual y el Counter
    // muestra la alerta — nunca se deja a un cliente sin forma de pedir.
    const canChargeOnline =
      methodsEnabled.includes("online") &&
      (restaurant.currency ?? "").toUpperCase() !== "COP";
    if (
      parsed.data.payment_method === "cash" &&
      canChargeOnline &&
      (parsed.data.order_type === "delivery" || parsed.data.order_type === "pickup") &&
      (customer_phone || customer_email)
    ) {
      const [{ data: stripeRow }, { data: flagged }, subRes] = await Promise.all([
        adminDb
          .from("restaurants")
          .select("stripe_onboarding_complete, stripe_account_id")
          .eq("id", restaurant_id)
          .maybeSingle(),
        adminDb
          .from("customers")
          .select("id")
          .eq("restaurant_id", restaurant_id)
          .gt("incident_count", 0)
          .or(
            [
              customer_phone ? `phone.eq.${customer_phone.replace(/[^0-9+]/g, "")}` : null,
              customer_phone ? `phone.eq.${customer_phone.replace(/[,()]/g, "")}` : null,
              customer_email ? `email.eq.${customer_email.replace(/[,()]/g, "")}` : null,
            ]
              .filter(Boolean)
              .join(","),
          )
          .limit(1),
        adminDb
          .from("subscriptions")
          .select("status, trial_end, current_period_end, plan_id, past_due_since")
          .eq("restaurant_id", restaurant_id)
          .maybeSingle(),
      ]);
      // A card order would be rejected later if the plan has no online
      // payments; if the plan can't be read, let the cash order through.
      const planAllowsOnline =
        !subRes.error && onlinePaymentsAllowedByPlan(subRes.data);
      if (
        stripeRow?.stripe_onboarding_complete &&
        stripeRow?.stripe_account_id &&
        planAllowsOnline &&
        (flagged?.length ?? 0) > 0
      ) {
        return NextResponse.json(
          {
            error: en
              ? "For this order, please pay online with a card."
              : "Para este pedido, paga online con tarjeta.",
            code: "PREPAY_REQUIRED",
          },
          { status: 409 },
        );
      }
    }

    // Validate required fields per order type
    // Use the already-sanitized variable, not body.delivery_address
    if (parsed.data.order_type === "delivery") {
      const addr = (delivery_address ?? "").trim();
      if (!addr || addr.length < 5) {
        return NextResponse.json(
          {
            error: en
              ? "A delivery address is required."
              : "Se requiere una dirección de entrega.",
          },
          { status: 400 },
        );
      }

      // Delivery-radius enforcement. Only possible when the restaurant is
      // geocoded AND the customer picked an autocompleted address (coords
      // present) — manually-typed addresses keep the legacy advisory behavior.
      const restLat = Number(restaurant.latitude);
      const restLng = Number(restaurant.longitude);
      const radiusKm = Number(restaurant.delivery_radius_km) || 0;
      // Dirección escrita a mano (sin coordenadas): no se geocodifica aquí.
      // Guardar el punto de Mapbox va contra sus términos (geocodificación
      // temporal) y sumaba hasta 3 s al pedido. El mapa del cliente la ubica al
      // mostrarla, sesgada a la zona del local (DeliveryMap.geocodeMapbox).
      if (
        radiusKm > 0 &&
        Number.isFinite(restLat) &&
        Number.isFinite(restLng) &&
        deliveryLat !== null &&
        deliveryLng !== null
      ) {
        const distKm = haversineKm(restLat, restLng, deliveryLat, deliveryLng);
        if (distKm > radiusKm) {
          return NextResponse.json(
            {
              error: en
                ? "This address is outside the restaurant's delivery area."
                : "Esta dirección está fuera del área de entrega del restaurante.",
              code: "OUT_OF_ZONE",
            },
            { status: 400 },
          );
        }
      }
    }

    if (parsed.data.order_type === "dine_in" && !(table_name ?? "").trim()) {
      return NextResponse.json(
        {
          error: en
            ? "A table number is required for dine-in orders."
            : "Se requiere el número de mesa para órdenes en mesa.",
        },
        { status: 400 },
      );
    }

    // Pause guard — if the restaurant paused orders, reject new ones
    const pausedUntil = restaurant.orders_paused_until;
    if (pausedUntil && new Date(pausedUntil) > new Date()) {
      return NextResponse.json(
        {
          error: en
            ? "This restaurant is not accepting orders right now. Please try again later."
            : "El restaurante no está aceptando órdenes en este momento. Intenta más tarde.",
          code: "PAUSED",
        },
        { status: 503 },
      );
    }

    // Hora programada pasada o a menos de 5 min: rechazar. Convertirla en
    // "lo antes posible" mandaba a cocinar YA un pedido que el cliente veía
    // como "mañana 8:00" (iOS no respeta el min del selector).
    if (typeof body.scheduled_for === "string" && body.scheduled_for && !validScheduledFor(body.scheduled_for)) {
      return NextResponse.json(
        {
          error: en
            ? "That time has passed or is too soon. Please pick a later time."
            : "Esa hora ya pasó o está muy cerca. Elige una más tarde.",
          code: "SCHEDULE_TOO_SOON",
        },
        { status: 400 },
      );
    }

    // Horario de atención. Un pedido programado se valida a SU hora; uno con
    // scheduled_for pasado o inválido se trata como inmediato (antes se saltaba
    // el chequeo y entraba con el local cerrado). Cruza medianoche: isOpenAt.
    // Días especiales (feriados) mandan sobre el horario semanal.
    const opHours = (restaurant.operating_hours ?? {}) as OperatingHours;
    const special = restaurant.special_hours;
    if (hasSchedule(opHours, special)) {
      const tz = restaurant.timezone ?? "UTC";
      const scheduled = validScheduledFor(body.scheduled_for);
      if (scheduled) {
        if (!isOpenAt(opHours, inTimeZone(scheduled, tz), special)) {
          return NextResponse.json(
            {
              error: en
                ? "The restaurant is closed at that time. Please pick another time."
                : "El restaurante está cerrado a esa hora. Elige otro horario.",
              code: "CLOSED_AT_TIME",
            },
            { status: 400 },
          );
        }
      } else if (!isOpenAt(opHours, inTimeZone(new Date(), tz), special)) {
        return NextResponse.json(
          {
            error: en
              ? "This restaurant is currently closed. You can schedule an order for later."
              : "El restaurante está cerrado en este momento. Puedes programar tu pedido para más tarde.",
            code: "CLOSED_NOW",
          },
          { status: 503 },
        );
      }
    }

    // Plan gratis = sin pagos online. MENIUS no cobra comisión por pedido: el
    // cobro con tarjeta es direct charge en la cuenta Stripe del restaurante.
    let isFreeTier = false; // hoisted so it's accessible in the Stripe Connect block below

    // Check subscription — enforce monthly limit for FREE-tier restaurants
    try {
      // adminDb: con la anon key RLS no deja leer subscriptions → sub
      // llegaba siempre null y el gate de plan decidía sobre nada.
      const { data: sub } = await adminDb
        .from("subscriptions")
        .select(
          "status, trial_end, current_period_end, plan_id, past_due_since",
        )
        .eq("restaurant_id", restaurant_id)
        .maybeSingle();
      isFreeTier = isFreeTierPlan(sub);
    } catch (subErr) {
      logger.warn(
        "Subscription check failed during order creation — proceeding without plan enforcement",
        { error: subErr },
      );
      // On subscription check failure: treat as non-free (don't block)
      isFreeTier = false;
    }

    // Plan Free = solo en mesa (plans.ts: "Solo dine-in en efectivo"). La tienda
    // ya no ofrece pickup/delivery en Free (menu-data: toPublicRestaurant); esto
    // cierra el paso por API o con una página vieja abierta.
    if (isFreeTier && parsed.data.order_type !== "dine_in") {
      return NextResponse.json(
        {
          error: en
            ? "This restaurant only takes dine-in orders right now."
            : "Por ahora este restaurante solo recibe pedidos en mesa.",
          code: "PLAN_DINE_IN_ONLY",
        },
        { status: 403 },
      );
    }

    const productIds = parsed.data.items.map((i) => i.product_id);

    const [
      { data: dbProducts },
      { data: dbVariants },
      { data: dbExtras },
      { data: dbModGroups },
      { data: dbCategoryHours },
    ] = await Promise.all([
      supabase
        .from("products")
        .select("id, name, price, in_stock, dine_in_only, track_inventory, stock_qty, available_from, available_until, category_id")
        .in("id", productIds)
        .eq("restaurant_id", restaurant_id),
      supabase
        .from("product_variants")
        .select("id, product_id, name, price_delta, sort_order")
        .in("product_id", productIds)
        .order("sort_order", { ascending: true }),
      supabase
        .from("product_extras")
        .select("id, product_id, price")
        .in("product_id", productIds),
      supabase
        .from("modifier_groups")
        .select(
          // sort_order + ticket_*: arman las líneas del ticket (lib/modifier-lines).
          "id, product_id, name, is_required, min_select, max_select, depends_on_option_id, depends_on_option_ids, sort_order, ticket_label, ticket_layout",
        )
        .in("product_id", productIds),
      // Categorías con horario (Breakfast 6–11): el menú las bloquea, pero eso
      // es solo pantalla — un carrito viejo o la API las saltaba. También las
      // que piden aviso mínimo (catering: 48 h).
      supabase
        .from("categories")
        .select("id, available_from, available_to, min_notice_hours")
        .eq("restaurant_id", restaurant_id)
        .or("available_from.not.is.null,available_to.not.is.null,min_notice_hours.gt.0"),
    ]);
    const categoryHours = new Map(
      (dbCategoryHours ?? [])
        .filter((c) => c.available_from != null || c.available_to != null)
        .map((c) => [
          c.id,
          { available_from: c.available_from, available_until: c.available_to },
        ]),
    );
    const categoryNotice: Record<string, number | null> = Object.fromEntries(
      (dbCategoryHours ?? []).map((c) => [c.id, c.min_notice_hours]),
    );

    const modGroupIds = (dbModGroups ?? []).map((g) => g.id);
    const { data: dbModOptions } =
      modGroupIds.length > 0
        ? await supabase
            .from("modifier_options")
            // "*": trae linked_product_id cuando existe la columna sin romper si todavía
            // no se corrió la migración (un 42703 acá frenaría TODOS los pedidos).
            .select("*")
            .in("group_id", modGroupIds)
        : { data: [] };

    // Opciones enganchadas a un plato (las sopas de "Which soup?"): valen solo si ese
    // plato está puesto hoy y no se agotó (lib/linked-options). Un producto que no
    // vuelve (apagado: la RLS no lo muestra) cuenta como "no está hoy".
    const linkedIds = linkedProductIds(dbModOptions ?? []);
    const linkedProducts = new Map<string, LinkedProductState>();
    if (linkedIds.length > 0) {
      const { data: lp } = await supabase
        .from("products")
        .select("id, is_active, in_stock")
        .in("id", linkedIds)
        .eq("restaurant_id", restaurant_id);
      for (const p of lp ?? []) linkedProducts.set(p.id, p);
    }
    const linkedStateOf = (o: { linked_product_id?: string | null }) =>
      linkedOptionState(o.linked_product_id, linkedProducts);

    const productMap = new Map((dbProducts ?? []).map((p) => [p.id, p]));
    const variantMap = new Map((dbVariants ?? []).map((v) => [v.id, v]));
    const extraMap = new Map((dbExtras ?? []).map((e) => [e.id, e]));
    const modOptionMap = new Map((dbModOptions ?? []).map((o) => [o.id, o]));
    const modGroupIdSet = new Set((dbModGroups ?? []).map((g) => g.id));
    const modGroupById = new Map((dbModGroups ?? []).map((g) => [g.id, g]));
    /** Nombres de todas las opciones de cada pregunta: el ticket nombra el plato por la elegida. */
    const optionNamesByGroup = new Map<string, string[]>();
    for (const o of dbModOptions ?? []) optionNamesByGroup.set(o.group_id, [...(optionNamesByGroup.get(o.group_id) ?? []), o.name]);
    /** Modificadores canónicos de un ítem → líneas del ticket (null si no tiene). */
    const ticketLinesFor = (
      mods: ReadonlyArray<{ group_id?: string | null; option_id?: string | null; option_name?: string; price_delta?: number }>,
    ) => {
      const byGroup = new Map<string, LineSelection>();
      for (const m of mods) {
        const g = m.group_id ? modGroupById.get(m.group_id) : undefined;
        const o = m.option_id ? modOptionMap.get(m.option_id) : undefined;
        if (!g || !o) continue;
        const sel: LineSelection = byGroup.get(g.id) ?? { group: g as LineGroup, options: [], allOptions: optionNamesByGroup.get(g.id) };
        sel.options.push({ id: o.id, name: o.name, price_delta: o.price_delta, is_default: o.is_default });
        byGroup.set(g.id, sel);
      }
      // Con opciones elegidas se guarda la foto aunque quede vacía: "Side of Turkey Bacon"
      // + Regular no escribe nada, y con null el ticket caía a la opción cruda ("Regular").
      return byGroup.size > 0 ? buildModLines(Array.from(byGroup.values())) : null;
    };
    const productsRequiringVariant = new Set(
      (dbVariants ?? []).map((v) => v.product_id),
    );
    // First variant per product (sort_order ASC) — used as fallback when client sends no variant_id
    const firstVariantByProduct = new Map<
      string,
      { id: string; price_delta: number }
    >();
    for (const v of dbVariants ?? []) {
      if (!firstVariantByProduct.has(v.product_id))
        firstVariantByProduct.set(v.product_id, v);
    }

    const modGroupsByProduct = new Map<string, typeof dbModGroups>();
    for (const g of dbModGroups ?? []) {
      const list = modGroupsByProduct.get(g.product_id) ?? [];
      list.push(g);
      modGroupsByProduct.set(g.product_id, list);
    }

    // Build a set of group IDs that have at least one option — used to skip
    // required validation for groups with no options (avoids blocking orders)
    // Las enganchadas que hoy no se ofrecen no cuentan: "Which soup?" sin ninguna sopa
    // puesta no aparece en el menú y no puede frenar el pedido.
    const groupsWithOptions = new Set(
      (dbModOptions ?? []).filter((o) => linkedStateOf(o) !== "hidden").map((o) => o.group_id),
    );

    // W5 — inventario: el trigger de la base descontaba con GREATEST(stock - qty, 0),
    // así que con 2 en stock aceptaba un pedido de 5. Se suma la cantidad por
    // producto (el mismo plato puede venir en varias líneas con distintas
    // opciones) y se rechaza antes de crear nada. El trigger queda de respaldo
    // para la carrera entre dos pedidos simultáneos.
    {
      const qtyByProduct = new Map<string, number>();
      for (const it of parsed.data.items) {
        qtyByProduct.set(it.product_id, (qtyByProduct.get(it.product_id) ?? 0) + it.qty);
      }
      for (const [pid, wanted] of Array.from(qtyByProduct)) {
        const p = productMap.get(pid) as
          | { name: string; track_inventory?: boolean | null; stock_qty?: number | null }
          | undefined;
        if (!p || p.track_inventory !== true || p.stock_qty == null) continue;
        if (wanted > p.stock_qty) {
          const left = Math.max(0, p.stock_qty);
          return NextResponse.json(
            {
              error: en
                ? `Only ${left} "${p.name}" left. Lower the quantity and try again.`
                : `Quedan solo ${left} de "${p.name}". Bajá la cantidad e intentá de nuevo.`,
              code: "STOCK_LIMIT",
              product_id: pid,
              available: left,
            },
            { status: 409 },
          );
        }
      }
    }

    // Aviso mínimo (catering 48 h): esos platos solo entran programados con esa
    // anticipación. El checkout ya lo pide; esto frena un carrito viejo o la API.
    const noticeHours = requiredNoticeHours(
      parsed.data.items.map((i) => productMap.get(i.product_id)?.category_id),
      categoryNotice,
    );
    if (!meetsNotice(validScheduledFor(body.scheduled_for), noticeHours, Date.now(), 15 * 60_000)) {
      return NextResponse.json(
        {
          error: en
            ? `Some items in your cart must be ordered at least ${noticeHours} hours ahead. Please schedule your order.`
            : `Algunos platos de tu carrito se piden con al menos ${noticeHours} horas de anticipación. Programa tu pedido.`,
          code: "NEEDS_NOTICE",
          notice_hours: noticeHours,
        },
        { status: 400 },
      );
    }

    // Hora local a la que se va a preparar el pedido (la programada, o ahora):
    // contra ella se valida el horario de cada opción (Grits 5:30–11 AM).
    const orderLocal = inTimeZone(
      validScheduledFor(body.scheduled_for) ?? new Date(),
      restaurant.timezone ?? "UTC",
    );

    for (const item of parsed.data.items) {
      const dbProduct = productMap.get(item.product_id);
      if (!dbProduct) {
        // Name the item and return its id so the client can drop it from a stale
        // cart instead of leaving the customer stuck on a generic error.
        return NextResponse.json(
          {
            error: en
              ? "An item in your cart is no longer on the menu. Remove it and try again."
              : "Un producto de tu carrito ya no está en el menú. Quitalo e intentá de nuevo.",
            code: "PRODUCT_UNAVAILABLE",
            product_id: item.product_id,
          },
          { status: 400 },
        );
      }
      if (dbProduct.in_stock === false) {
        return NextResponse.json(
          {
            error: en
              ? `"${dbProduct.name}" is sold out. Remove it and try again.`
              : `"${dbProduct.name}" está agotado. Quitalo e intentá de nuevo.`,
            code: "PRODUCT_SOLD_OUT",
            product_id: item.product_id,
          },
          { status: 400 },
        );
      }
      // Horario del plato (Oatmeal 5:30–11 AM) y de su categoría, a la hora del
      // pedido o la programada.
      const catHours = dbProduct.category_id
        ? categoryHours.get(dbProduct.category_id)
        : undefined;
      const closedHours = !isOptionAvailableAt(dbProduct, orderLocal, 10)
        ? dbProduct
        : catHours && !isOptionAvailableAt(catHours, orderLocal, 10)
          ? catHours
          : null;
      if (closedHours) {
        const hours = optionHoursLabel(closedHours, en ? "en" : "es");
        return NextResponse.json(
          {
            error: en
              ? `"${dbProduct.name}" is only served ${hours}. Remove it and try again.`
              : `"${dbProduct.name}" solo se sirve ${hours}. Quitalo e intentá de nuevo.`,
            code: "PRODUCT_OUT_OF_HOURS",
            product_id: item.product_id,
          },
          { status: 409 },
        );
      }
      // dine_in_only products (e.g. alcohol) can only be ordered when eating in.
      // Enforced server-side so it can't be bypassed via delivery/pickup, API, or a stale cart.
      if (
        (dbProduct as { dine_in_only?: boolean }).dine_in_only === true &&
        parsed.data.order_type !== "dine_in"
      ) {
        return NextResponse.json(
          {
            error: en
              ? `"${dbProduct.name}" is only available for dine-in.`
              : `"${dbProduct.name}" solo está disponible para consumo en el local.`,
          },
          { status: 400 },
        );
      }
      // If product requires a variant but client sent none, auto-assign the first (base) variant
      if (productsRequiringVariant.has(item.product_id) && !item.variant_id) {
        const fallback = firstVariantByProduct.get(item.product_id);
        if (fallback) {
          (item as Record<string, unknown>).variant_id = fallback.id;
        }
      }

      const itemGroups = modGroupsByProduct.get(item.product_id) ?? [];

      // Modificadores canónicos desde la DB. Antes se aceptaba lo que mandaba el
      // cliente: opciones inexistentes o '__legacy' ($0 pero con el nombre que
      // quisiera — "Size: Large" gratis), opciones de OTRO producto, repetidas,
      // y group_name/option_name inventados que llegaban así a cocina y ticket.
      // Ahora solo pasan opciones reales de los grupos de este producto, una vez
      // cada una, con nombre y precio de la DB.
      {
        const { modifiers: canonical, dropped } = canonicalizeModifiers(
          item.modifiers ?? [],
          itemGroups,
          modOptionMap,
        );
        if (dropped > 0) {
          logger.warn("dropped invalid modifiers (unknown, legacy, foreign or duplicate)", {
            restaurant_id,
            product: item.product_id,
            dropped,
          });
          // Refuse instead of silently dropping: a removed option may be a paid
          // extra the customer expects ("Extra cheese +$0.75") — billing less and
          // sending the kitchen a different dish than the one ordered is worse
          // than asking them to re-pick it.
          return NextResponse.json(
            {
              error: en
                ? `The options for "${dbProduct.name}" changed. Remove it and add it again.`
                : `Cambiaron las opciones de "${dbProduct.name}". Quitalo y agregalo de nuevo.`,
              code: "MODIFIERS_CHANGED",
              product_id: item.product_id,
            },
            { status: 409 },
          );
        }
        (item as Record<string, unknown>).modifiers = canonical;
      }

      // Conditional groups: a group with depends_on_option_id only exists while
      // that option is selected. Its modifiers are stripped here, BEFORE pricing,
      // so a forged (or merely stale) cart cannot bill a side that the chosen
      // Style never included — the client hides the group, the server refuses to
      // charge for it.
      const conditionalGroups = itemGroups.filter(
        (g) => dependencyIds(g).length > 0,
      );
      if (conditionalGroups.length > 0 && (item.modifiers ?? []).length > 0) {
        const groupOf = (m: { group_id?: string | null; option_id?: string | null }) =>
          m.group_id ?? (m.option_id ? modOptionMap.get(m.option_id)?.group_id : null);
        let kept = item.modifiers ?? [];
        // Repeated until stable: dropping a parent's selection can close a group
        // that hung off it ("any of" Home Fries/French Fries → Cheese on Potatoes).
        for (let pass = 0; pass <= conditionalGroups.length; pass++) {
          const chosen = new Set(
            kept.map((m) => m.option_id).filter((id): id is string => !!id),
          );
          const hiddenGroupIds = new Set(
            conditionalGroups
              .filter((g) => !dependencyIds(g).some((d) => chosen.has(d)))
              .map((g) => g.id),
          );
          const next = kept.filter((m) => {
            const gid = groupOf(m);
            return !gid || !hiddenGroupIds.has(gid);
          });
          if (next.length === kept.length) break;
          kept = next;
        }
        if (kept.length !== (item.modifiers ?? []).length) {
          logger.warn("dropped modifiers of a hidden conditional group", {
            restaurant_id,
            product: item.product_id,
          });
        }
        (item as Record<string, unknown>).modifiers = kept;
      }

      // Horario por opción. 10 min de gracia: quien la eligió a las 10:58 y
      // terminó de pagar a las 11:03 no debe rebotar.
      for (const m of item.modifiers ?? []) {
        const o = m.option_id ? modOptionMap.get(m.option_id) : undefined;
        if (o && !isOptionAvailableAt(o, orderLocal, 10)) {
          const hours = optionHoursLabel(o, en ? "en" : "es");
          return NextResponse.json(
            {
              error: en
                ? `"${o.name}" is only available ${hours}. Tap "${dbProduct.name}" in your cart and pick another option.`
                : `"${o.name}" solo está disponible ${hours}. Tocá "${dbProduct.name}" en el carrito y elegí otra opción.`,
              code: "OPTION_UNAVAILABLE",
              product_id: item.product_id,
            },
            { status: 409 },
          );
        }
        // La sopa elegida ya no está hoy o se acabó (carrito de ayer, la sacaron recién).
        const linked = o ? linkedStateOf(o) : "ok";
        if (o && linked !== "ok") {
          return NextResponse.json(
            {
              error: en
                ? `"${o.name}" ${linked === "sold_out" ? "is sold out" : "is not available"} today. Tap "${dbProduct.name}" in your cart and pick another option.`
                : `"${o.name}" ${linked === "sold_out" ? "se acabó" : "no está"} hoy. Tocá "${dbProduct.name}" en el carrito y elegí otra opción.`,
              code: "OPTION_UNAVAILABLE",
              product_id: item.product_id,
            },
            { status: 409 },
          );
        }
      }

      const priceResult = computeUnitPrice(
        item,
        productMap,
        variantMap,
        extraMap,
        modOptionMap,
      );
      if (priceResult.error === "invalid_variant") {
        return NextResponse.json(
          {
            error: en
              ? "One of your items changed. Please update it in the menu."
              : "Uno de tus platos cambió. Actualízalo en el menú.",
            code: "MODIFIERS_CHANGED",
          },
          { status: 400 },
        );
      }
      if (priceResult.error === "invalid_extra") {
        return NextResponse.json(
          {
            error: en
              ? "One of your items changed. Please update it in the menu."
              : "Uno de tus platos cambió. Actualízalo en el menú.",
            code: "MODIFIERS_CHANGED",
          },
          { status: 400 },
        );
      }
      const expectedUnitPrice = priceResult.unitPrice;

      const groups = modGroupsByProduct.get(item.product_id) ?? [];
      const chosenAfterPrune = new Set(
        (item.modifiers ?? [])
          .map((m) => m.option_id)
          .filter((id): id is string => !!id),
      );
      for (const grp of groups) {
        // A hidden conditional group must not block the order: a Regular burger
        // has no side to choose, so requiring one would reject a valid cart.
        const deps = dependencyIds(grp);
        if (deps.length > 0 && !deps.some((d) => chosenAfterPrune.has(d))) {
          continue;
        }
        // Modifiers are canonical at this point (real group_id from the DB).
        const selected = (item.modifiers ?? []).filter(
          (m) => m.group_id === grp.id,
        ).length;
        // max_select applies to EVERY group — before, only required groups were
        // checked, so an optional "pick up to 2" group accepted any number.
        if (grp.max_select > 0 && selected > grp.max_select) {
          return NextResponse.json(
            {
              // Bilingüe y con el plato: el checkout muestra este texto tal cual.
              error: en
                ? `"${dbProduct.name}": choose at most ${grp.max_select} in "${grp.name}".`
                : `"${dbProduct.name}": elegí como máximo ${grp.max_select} en "${grp.name}".`,
              code: "MODIFIER_MAX",
              product_id: item.product_id,
            },
            { status: 400 },
          );
        }
        if (!grp.is_required) continue;
        // Skip validation if the group has no options — avoids blocking orders
        // when a required modifier group was created but has no options yet
        if (!groupsWithOptions.has(grp.id)) continue;
        if (selected < grp.min_select) {
          return NextResponse.json(
            {
              error: en
                ? `"${dbProduct.name}": choose ${grp.min_select} in "${grp.name}". Tap the item in your cart to edit it.`
                : `"${dbProduct.name}": elegí ${grp.min_select} en "${grp.name}". Tocá el plato en el carrito para editarlo.`,
              code: "MODIFIER_REQUIRED",
              product_id: item.product_id,
            },
            { status: 400 },
          );
        }
      }

      // Always assign server-calculated price — never trust the client value
      if (
        item.unit_price !== 0 &&
        Math.abs(item.unit_price - expectedUnitPrice) > 0.02
      ) {
        logger.error(
          "Price mismatch (client vs server) — server value applied",
          {
            restaurant_id,
            product: item.product_id,
            sent: item.unit_price,
            expected: expectedUnitPrice,
          },
        );
        captureError(
          new Error(
            "Price mismatch: client sent different price than server calculated",
          ),
          {
            restaurant_id,
            product: item.product_id,
            sent: item.unit_price,
            expected: expectedUnitPrice,
          },
        );
      }
      item.unit_price = expectedUnitPrice;
      item.line_total = expectedUnitPrice * item.qty;
    }

    const serverDeliveryFee = Number(restaurant.delivery_fee) || 0;
    // En efectivo la propina se da en mano: nunca entra al pedido (tipAllowedFor).
    // Tampoco si el dueño la apagó para este tipo de pedido (tip_settings).
    const rawTip = tipAllowedFor(parsed.data.payment_method) &&
      tipEnabledFor(restaurant.tip_settings, parsed.data.order_type)
      ? Math.max(0, Number(parsed.data.tip_amount) || 0)
      : 0;
    const subtotal = parsed.data.items.reduce(
      (sum, item) => sum + item.line_total,
      0,
    );

    // Delivery minimum order — checked against the server-recomputed subtotal,
    // BEFORE generate_order_number so rejections don't burn sequence numbers.
    const minOrder = Number(restaurant.delivery_min_order) || 0;
    if (parsed.data.order_type === "delivery" && minOrder > 0 && subtotal < minOrder) {
      const minFormatted = formatPrice(minOrder, restaurant.currency ?? "MXN");
      return NextResponse.json(
        {
          error: en
            ? `Minimum order for delivery is ${minFormatted}.`
            : `El pedido mínimo para domicilio es ${minFormatted}.`,
        },
        { status: 400 },
      );
    }

    // adminDb: la función es SECURITY INVOKER y cuenta los pedidos del día;
    // con la anon key RLS no la deja ver pedidos y casi todos caían al número
    // de respaldo ORD-<base36> en vez del correlativo.
    const { data: orderNum } = await adminDb.rpc("generate_order_number", {
      rest_id: restaurant_id,
    });
    const orderNumber =
      orderNum ?? `ORD-${Date.now().toString(36).toUpperCase()}`;

    let discountAmt = 0;
    if (promo_code) {
      // adminDb: promotions ya no es legible con la anon key.
      const { data: promo } = await adminDb
        .from("promotions")
        .select(
          "discount_type, discount_value, min_order, expires_at, max_uses, current_uses, is_active",
        )
        .eq("restaurant_id", restaurant_id)
        .eq("code", promo_code.toUpperCase().trim())
        .eq("is_active", true)
        .maybeSingle();

      if (
        promo &&
        !(promo.expires_at && new Date(promo.expires_at) < new Date()) &&
        !(promo.max_uses && promo.current_uses >= promo.max_uses) &&
        !(promo.min_order && subtotal < Number(promo.min_order))
      ) {
        discountAmt =
          promo.discount_type === "percentage"
            ? Math.round(subtotal * Number(promo.discount_value)) / 100
            : Number(promo.discount_value);
        discountAmt = Math.min(discountAmt, subtotal);
      }
    }

    // Run independent reads in parallel: loyalty_config (only if redeeming),
    // tables (only for dine_in), in a single round-trip.
    const wantsLoyalty = loyalty_points_redeemed > 0 && !!loyalty_account_id;
    const wantsTable = !!table_name && parsed.data.order_type === "dine_in";

    const [loyaltyConfigRes, tableRowRes] = await Promise.all([
      wantsLoyalty
        ? adminDb
            .from("loyalty_config")
            .select("enabled, min_redeem_points, peso_per_point")
            .eq("restaurant_id", restaurant_id)
            .maybeSingle()
        : Promise.resolve({
            data: null as {
              enabled: boolean;
              min_redeem_points: number;
              peso_per_point: number;
            } | null,
          }),
      wantsTable
        ? adminDb
            .from("tables")
            .select("id")
            .eq("restaurant_id", restaurant_id)
            .eq("name", table_name)
            .eq("is_active", true)
            .maybeSingle()
        : Promise.resolve({ data: null as { id: string } | null }),
    ]);

    const loyaltyConfig = loyaltyConfigRes.data;
    const resolvedTableIdEarly = tableRowRes.data?.id ?? null;

    // Validate and apply loyalty points redemption
    let loyaltyDiscountAmt = 0;
    let validatedLoyaltyPoints = 0;
    let loyaltyPesoPerPoint = 0;
    if (wantsLoyalty) {
      loyaltyPesoPerPoint = loyaltyConfig?.peso_per_point ?? 0;

      if (loyaltyConfig?.enabled) {
        const normalizedOrderPhone =
          parsed.data.customer_phone?.replace(/\D/g, "") ?? "";
        const { data: account } = await adminDb
          .from("loyalty_accounts")
          .select("id, points, customer_phone")
          .eq("id", loyalty_account_id)
          .eq("restaurant_id", restaurant_id)
          .maybeSingle();

        // Verify the account belongs to the phone number on this order
        // — prevents someone using a known account_id to steal another customer's points
        const accountPhone = account?.customer_phone?.replace(/\D/g, "") ?? "";
        // Sin teléfono en el pedido (mesa) NO hay canje: antes un teléfono
        // vacío "coincidía" con cualquier cuenta.
        const phoneMatches =
          normalizedOrderPhone !== "" &&
          accountPhone === normalizedOrderPhone;
        if (account && !phoneMatches) {
          logger.warn("Loyalty account phone mismatch — skipping redemption", {
            account_id: loyalty_account_id,
            restaurant_id,
          });
        }

        if (
          account &&
          phoneMatches &&
          account.points >= loyaltyConfig.min_redeem_points &&
          loyalty_points_redeemed >= loyaltyConfig.min_redeem_points
        ) {
          // Clamp to what the customer actually has
          const pointsToRedeem = Math.min(
            loyalty_points_redeemed,
            account.points,
          );
          loyaltyDiscountAmt = Math.min(
            Math.floor(pointsToRedeem * loyaltyConfig.peso_per_point * 100) /
              100,
            subtotal - discountAmt, // cannot exceed remaining subtotal
          );
          validatedLoyaltyPoints = pointsToRedeem;
        }
      }
    }

    const taxRate = Number(restaurant.tax_rate) || 0;
    const taxIncluded = restaurant.tax_included ?? false;
    const { tipAmt, deliveryFeeAmt, totalDiscountAmt, taxAmt, total } =
      computeOrderTotals({
        items: parsed.data.items.map((i) => ({
          unit_price: i.unit_price,
          qty: i.qty,
        })),
        deliveryFee: serverDeliveryFee,
        isDelivery: parsed.data.order_type === "delivery",
        rawTip,
        discountAmt,
        loyaltyDiscountAmt,
        taxRate,
        taxIncluded,
      });

    // scheduled_for: parse ISO string from body, validate, reject if in the past
    const scheduledFor: string | null = validScheduledFor(body.scheduled_for)?.toISOString() ?? null;

    // TWO opaque tokens with separate privileges (never mix them):
    //  - driver_tracking_token: ACTION token — the driver PWA can mark statuses,
    //    post GPS and upload the POD photo with it. Only travels on the printed QR.
    //  - customer_token: VIEW-ONLY token — gates customer PII on the public
    //    tracker (order_number alone is sequential/guessable). This is the one
    //    embedded in customer URLs and payment-gateway redirects.
    const isDelivery = parsed.data.order_type === "delivery";
    const preToken = crypto.randomUUID();
    const custToken = crypto.randomUUID();
    // Driver-link expiry stays delivery-only (the customer tracker doesn't expire it).
    // Programado (catering con 48 h de aviso): 24 h desde la hora de entrega, no
    // desde que se hizo el pedido. Si no, el QR del ticket llegaba vencido.
    const preTokenExpiresAt = isDelivery
      ? new Date(Math.max(Date.now(), scheduledFor ? Date.parse(scheduledFor) : 0) + 24 * 60 * 60 * 1000).toISOString()
      : null;

    // table_id FK already resolved in the parallel block above
    const resolvedTableId: string | null = resolvedTableIdEarly;

    const orderInsert: Record<string, any> = {
      restaurant_id,
      order_number: orderNumber,
      customer_name: parsed.data.customer_name,
      customer_email: customer_email || null,
      customer_phone: parsed.data.customer_phone || null,
      notes: parsed.data.notes,
      total,
      status: "pending",
      order_type: parsed.data.order_type,
      payment_method: parsed.data.payment_method,
      delivery_address: delivery_address || null,
      table_name: table_name || null,
      table_id: resolvedTableId,
      promo_code: promo_code || "",
      discount_amount: totalDiscountAmt,
      idempotency_key: idempotencyKey || null,
      scheduled_for: scheduledFor,
      include_utensils: utensilsRequested(body.include_utensils),
      // Solo delivery lleva token de driver. En pickup/dine_in el token no tiene
      // uso y ademas nacia sin expiracion (preTokenExpiresAt = null), asi que
      // quedaba vivo para siempre: los chequeos son `if (expiry && ...)` y con
      // null nunca dan por vencido. Ese token se imprime en el ticket, y contra
      // /api/driver/order devuelve nombre y telefono del cliente sin auth.
      driver_tracking_token: isDelivery ? preToken : null,
      driver_token_expires_at: preTokenExpiresAt,
      customer_token: custToken,
      customer_locale: customerLocale,
    };
    if (tipAmt > 0) orderInsert.tip_amount = tipAmt;
    if (deliveryFeeAmt > 0) orderInsert.delivery_fee = deliveryFeeAmt;
    if (isDelivery && deliveryLat !== null && deliveryLng !== null) {
      orderInsert.delivery_lat = deliveryLat;
      orderInsert.delivery_lng = deliveryLng;
    }
    if (taxAmt > 0) orderInsert.tax_amount = taxAmt;
    if (loyaltyDiscountAmt > 0) {
      orderInsert.loyalty_discount = loyaltyDiscountAmt;
      orderInsert.loyalty_points_redeemed = validatedLoyaltyPoints;
    }

    // Reject free-tier online payments BEFORE inserting the order to avoid ghost records.
    // Apple/Google Pay ("wallet") es cobro online igual: antes solo se miraba
    // "online" y el wallet saltaba el gate de plan (W8).
    if (
      (parsed.data.payment_method === "online" || parsed.data.payment_method === "wallet") &&
      isFreeTier
    ) {
      return NextResponse.json(
        {
          error: en
            ? "Online payment requires a paid plan. Please pay in person or ask the restaurant to upgrade."
            : "Los pagos en línea requieren un plan de pago. Paga en persona o pide al restaurante que actualice su plan.",
        },
        { status: 403 },
      );
    }

    // Atomically increment promo usage BEFORE inserting the order.
    // The RPC re-checks max_uses with a row-level lock so concurrent orders can't both pass.
    let promoIncremented = false;
    if (promo_code && discountAmt > 0) {
      const { data: promoOk } = await adminDb.rpc("increment_promo_usage", {
        p_code: promo_code.toUpperCase().trim(),
        p_restaurant_id: restaurant_id,
      });
      if (!promoOk) {
        return NextResponse.json(
          {
            error: en
              ? "This promo code is no longer valid or has reached its usage limit."
              : "Este código promocional ya no es válido o alcanzó su límite de usos.",
          },
          { status: 400 },
        );
      }
      promoIncremented = true;
    }

    const { data: order, error: orderError } = await adminDb
      .from("orders")
      .insert(orderInsert)
      .select()
      .single();

    if (orderError) {
      if (orderError.code === "23505" && idempotencyKey) {
        // Race condition: two concurrent requests with same key — return the winner's order.
        // Do NOT roll back the promo: the winning insert already committed it.
        const { data: raceWinner } = await adminDb
          .from("orders")
          .select("id, order_number, total")
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();
        if (raceWinner) {
          return NextResponse.json(
            {
              order_id: raceWinner.id,
              order_number: raceWinner.order_number,
              total: raceWinner.total,
              idempotent: true,
            },
            { status: 200 },
          );
        }
      }
      logger.error("Failed to insert order", {
        error: orderError.message,
        restaurantId: restaurant.id,
      });
      if (promoIncremented && orderError.code !== "23505") {
        adminDb
          .rpc("decrement_promo_usage", {
            p_code: promo_code!.toUpperCase().trim(),
            p_restaurant_id: restaurant_id,
          })
          .then(({ error: e }) => {
            if (e)
              logger.error("Failed to rollback promo usage", {
                error: e.message,
              });
          });
      }
      return NextResponse.json(
        { error: "No se pudo crear la orden. Intenta de nuevo." },
        { status: 500 },
      );
    }

    // Si el pedido se deshace más abajo (se borra tras un error), el uso del
    // código promo vuelve: antes quedaba consumido por un pedido que no existe.
    const releasePromo = () => {
      if (!promoIncremented) return;
      promoIncremented = false;
      adminDb
        .rpc("decrement_promo_usage", {
          p_code: promo_code!.toUpperCase().trim(),
          p_restaurant_id: restaurant_id,
        })
        .then(({ error: e }) => {
          if (e) logger.error("Failed to rollback promo usage", { error: e.message });
        });
    };

    const { data: insertedItems, error: itemsError } = await adminDb
      .from("order_items")
      .insert(
        parsed.data.items.map((item) => {
          const dbProd = productMap.get(item.product_id);
          const dbVar = item.variant_id
            ? variantMap.get(item.variant_id)
            : undefined;
          return {
            order_id: order.id,
            product_id: item.product_id,
            variant_id: item.variant_id,
            qty: item.qty,
            unit_price: item.unit_price,
            line_total: item.line_total,
            // Same treatment as the order note: no markup, bounded (the sheet caps at 200).
            notes: sanitizeMultiline(item.notes, 300),
            // Snapshot current names so historical orders are not affected by future menu edits
            product_name: dbProd?.name ?? "",
            variant_name: dbVar?.name ?? "",
            // Líneas del ticket/Counter ("with Swiss cheese  $1.50"), también foto.
            modifier_lines: ticketLinesFor(item.modifiers ?? []),
          };
        }),
      )
      .select("id");

    if (itemsError) {
      logger.error("order_items insert failed — attempting rollback", {
        order_id: order.id,
        error: itemsError.message,
      });
      releasePromo();
      const { error: rollbackErr } = await adminDb
        .from("orders")
        .delete()
        .eq("id", order.id);
      if (rollbackErr) {
        // Delete failed — mark cancelled so this ghost order doesn't appear as actionable
        // in the dashboard. A cancelled order is visible but clearly not pending action.
        logger.error(
          "rollback delete failed — marking order cancelled to prevent ghost",
          {
            order_id: order.id,
            delete_error: rollbackErr.message,
          },
        );
        await adminDb
          .from("orders")
          .update({
            status: "cancelled",
            notes: "[auto-cancelled: items insert failed]",
          })
          .eq("id", order.id);
      }
      return NextResponse.json(
        { error: "Error guardando items" },
        { status: 500 },
      );
    }

    // Deduct loyalty points atomically using PostgreSQL RPC with FOR UPDATE lock.
    // This prevents the double-spend race condition where two concurrent orders
    // could both read the same balance and both succeed in spending the same points.
    if (validatedLoyaltyPoints > 0 && loyalty_account_id) {
      try {
        const { data: redemptionResult, error: rpcError } = await adminDb.rpc(
          "redeem_loyalty_points",
          {
            p_account_id: loyalty_account_id,
            p_restaurant_id: restaurant_id,
            p_order_id: order.id,
            p_order_number: order.order_number,
            p_points_to_redeem: validatedLoyaltyPoints,
            p_peso_per_point: loyaltyPesoPerPoint,
          },
        );

        if (rpcError) {
          logger.error("Loyalty redemption RPC failed", {
            error: rpcError.message,
            account_id: loyalty_account_id,
            order_id: order.id,
          });
        } else if (redemptionResult?.[0]?.redeemed_points === 0) {
          logger.warn(
            "Loyalty redemption returned 0 — insufficient points or account not found",
            {
              account_id: loyalty_account_id,
              requested: validatedLoyaltyPoints,
            },
          );
        }
      } catch (err) {
        // Non-critical — order already saved, points just weren't deducted
        logger.error("Loyalty redemption RPC exception", {
          error: err instanceof Error ? err.message : String(err),
          account_id: loyalty_account_id,
          order_id: order.id,
        });
      }
    }

    const orderedItems = insertedItems ?? [];
    const extrasToInsert: Array<{
      order_item_id: string;
      extra_id: string;
      price: number;
    }> = [];
    const modifiersToInsert: Array<{
      order_item_id: string;
      group_id: string | null;
      option_id: string | null;
      group_name: string;
      option_name: string;
      price_delta: number;
    }> = [];

    parsed.data.items.forEach((item, idx) => {
      const orderItemId = orderedItems[idx]?.id;
      if (!orderItemId) return;

      for (const ex of item.extras) {
        // Always use the server-side DB price — never trust the client-supplied value.
        // The billing already uses extraMap (line ~283), this keeps the stored record consistent.
        const serverExtraPrice = extraMap.get(ex.extra_id)?.price ?? ex.price;
        extrasToInsert.push({
          order_item_id: orderItemId,
          extra_id: ex.extra_id,
          price: serverExtraPrice,
        });
      }
      for (const mod of item.modifiers ?? []) {
        const gid = mod.group_id ?? "";
        const oid = mod.option_id ?? "";
        const isLegacyMod = !oid || oid.startsWith("__legacy");
        // Use server-side price_delta from modOptionMap — never trust the client value.
        // Legacy modifiers have no DB record; $0 is correct (matches billing logic above).
        const serverPriceDelta = isLegacyMod
          ? 0
          : (modOptionMap.get(oid)?.price_delta ?? 0);
        // Only pass group_id/option_id if they actually exist in the DB.
        // Sending a UUID that was deleted or never existed causes a FK constraint
        // violation on insert — the root cause of "Error saving order details".
        const safeGroupId =
          !gid || gid.startsWith("__legacy") || !modGroupIdSet.has(gid)
            ? null
            : gid;
        const safeOptionId = isLegacyMod || !modOptionMap.has(oid) ? null : oid;
        modifiersToInsert.push({
          order_item_id: orderItemId,
          group_id: safeGroupId,
          option_id: safeOptionId,
          group_name: mod.group_name ?? "",
          option_name: mod.option_name ?? "",
          price_delta: serverPriceDelta,
        });
      }
    });

    if (extrasToInsert.length > 0 || modifiersToInsert.length > 0) {
      const insertJobs: Promise<any>[] = [];
      if (extrasToInsert.length > 0)
        insertJobs.push(
          Promise.resolve(
            adminDb.from("order_item_extras").insert(extrasToInsert),
          ),
        );
      if (modifiersToInsert.length > 0)
        insertJobs.push(
          Promise.resolve(
            adminDb.from("order_item_modifiers").insert(modifiersToInsert),
          ),
        );
      const detailResults = await Promise.all(insertJobs);
      const detailErrors = detailResults.filter((r) => r?.error);
      if (detailErrors.length > 0) {
        // Extras/modifiers are part of the order contract (e.g. "sin gluten", size selection).
        // A partial order without them would silently misrepresent the customer's request.
        // Roll back the full order so the customer can retry cleanly.
        logger.error("order_item detail insert failed — rolling back order", {
          order_id: order.id,
          errors: detailErrors.map((r) => ({
            message: r.error.message,
            code: r.error.code,
          })),
        });
        releasePromo();
        const { error: rollbackErr } = await adminDb
          .from("orders")
          .delete()
          .eq("id", order.id);
        if (rollbackErr) {
          logger.error("rollback delete failed — marking order cancelled", {
            order_id: order.id,
            delete_error: rollbackErr.message,
          });
          await adminDb
            .from("orders")
            .update({
              status: "cancelled",
              notes: "[auto-cancelled: detail insert failed]",
            })
            .eq("id", order.id);
          // Degraded path only: the delete failed, so a cancelled order now lives in DB.
          // The customer may have paid — notify them it was cancelled so they aren't left
          // waiting on an order that will never progress. Fire-and-forget (never blocks the
          // 500 response). On the happy path above the order is fully deleted → nothing to notify.
          notifyStatusChange({
            orderId: order.id,
            orderNumber: order.order_number,
            restaurantId: restaurant_id,
            status: "cancelled",
            customerName: parsed.data.customer_name,
            customerEmail: customer_email || undefined,
            customerPhone: parsed.data.customer_phone || undefined,
          }).catch(() => {});
        }
        return NextResponse.json(
          {
            error: en
              ? "Error saving order details. Please try again."
              : "Error guardando detalles del pedido. Intenta de nuevo.",
          },
          { status: 500 },
        );
      }
    }

    // El cliente del CRM lo crea/actualiza el trigger trg_link_order_to_customer
    // (BEFORE INSERT en orders → upsert_customer_from_order) y deja
    // orders.customer_id. Antes la ruta lo llamaba OTRA vez con la anon key:
    // fallaba siempre en silencio (y con permisos habría contado doble), y
    // arrastraba la limpieza del tag de reactivación, que nunca corría.
    // Remove reactivation_sent tag now that the customer ordered again, so they
    // can receive future reactivation emails if they become inactive again.
    // Con afterResponse: un .then() suelto podía cortarse al terminar la
    // función en Vercel, y con él se perdía el consentimiento de marketing.
    if (customer_email) {
      afterResponse(async () => {
        const { data: cust } = await adminDb
          .from("customers")
          .select("id, tags")
          .eq("restaurant_id", restaurant_id)
          // Case-insensitive but literal: "%" and "_" in an address are not wildcards.
          .ilike("email", customer_email.replace(/[\\%_]/g, (c) => "\\" + c))
          .maybeSingle();
        if (!cust) return;
        const tags = (cust.tags ?? []) as string[];
        let newTags = tags.filter((t) => t !== "reactivation_sent");
        // Consentimiento de marketing: lo marcó en ESTE pedido. Sin marcar no se
        // toca: no destildar no es darse de baja. Una baja solo se revierte con el
        // link firmado de /api/unsubscribe: el email de un pedido no prueba que
        // quien pide sea el dueño de esa casilla.
        if (marketing_opt_in && !newTags.includes("unsubscribed") && !newTags.includes("marketing_opt_in")) {
          newTags.push("marketing_opt_in");
        }
        if (newTags.length === tags.length && newTags.every((t, i) => t === tags[i])) return;
        const { error: tagErr } = await adminDb.from("customers").update({ tags: newTags }).eq("id", cust.id);
        if (tagErr) logger.warn("customer tags update failed", { error: tagErr.message });
      });
    }

    // First order "wow" email — fire-and-forget to restaurant owner
    if (restaurant.notification_email) {
      Promise.resolve(
        adminDb
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("restaurant_id", restaurant_id),
      )
        .then(({ count }) => {
          if (count === 1 && restaurant.notification_email) {
            const en = restaurant.locale === "en";
            const dashUrl = `${process.env.NEXT_PUBLIC_APP_URL || "https://menius.app"}/app`;
            sendEmail({
              to: restaurant.notification_email,
              subject: en
                ? `🎉 ${restaurant.name} just received its first order!`
                : `🎉 ¡${restaurant.name} acaba de recibir su primer pedido!`,
              html: buildFirstOrderWowEmail(restaurant.name, dashUrl, en),
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }

    // For online payments via Stripe Checkout: create session BEFORE sending notifications
    // so that if Stripe rejects (no connected account), we can roll back and return early
    // without the restaurant already having received a phantom order notification.
    // 'wallet' payments (Apple Pay / Google Pay) use a PaymentIntent directly — no Checkout Session needed.
    const isColombianCurrency =
      (restaurant.currency ?? "").toUpperCase() === "COP";
    let stripeUrl: string | null = null;
    if (parsed.data.payment_method === "online" && !isColombianCurrency) {
      try {
        const stripe = getStripe();
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://menius.app";
        const { data: restStripe } = await adminDb
          .from("restaurants")
          .select("stripe_account_id, stripe_onboarding_complete, logo_url, config_overrides")
          .eq("id", restaurant_id)
          .maybeSingle();

        const connectedAccount = restStripe?.stripe_onboarding_complete
          ? restStripe?.stripe_account_id
          : null;

        if (!connectedAccount) {
          // Stripe Connect not configured for this restaurant.
          // Refuse instead of silently collecting funds into the platform account.
          releasePromo();
          await adminDb.from("orders").delete().eq("id", order.id);
          return NextResponse.json(
            {
              error: en
                ? "Online payment is not available for this restaurant yet. Please pay in person."
                : "El pago en línea no está disponible para este restaurante aún. Por favor paga en persona.",
            },
            { status: 400 },
          );
        }

        // Online payments require at least Starter plan. Free-tier restaurants
        // cannot accept card payments even if they have a connected account.
        if (isFreeTier) {
          releasePromo();
          await adminDb.from("orders").delete().eq("id", order.id);
          return NextResponse.json(
            {
              error: en
                ? "Online payment requires a paid plan. Please pay in person or ask the restaurant to upgrade."
                : "El pago en línea requiere un plan de pago. Por favor paga en persona o pide al restaurante que actualice su plan.",
            },
            { status: 403 },
          );
        }

        // Pago dentro de la tienda (tanda 4): el checkout cobra con Stripe
        // Elements sobre /api/payments/intent y no hace falta sesión. Si el
        // restaurante tiene prendido el respaldo (config_overrides
        // .pay_hosted_checkout), se crea la sesión igual y el checkout redirige.
        const payInStore =
          parsed.data.pay_in_store === true && !payHostedCheckout(restStripe?.config_overrides);

        // Una sola línea con el total validado en el servidor (subtotal + envío
        // + impuestos + propina − descuentos). Antes se mandaban los productos
        // sueltos: Stripe cobraba solo los items y el restaurante perdía envío,
        // impuestos y propina, y los descuentos no se aplicaban. Mismo patrón
        // que /api/payments/checkout.
        const lineItems: import("stripe").Stripe.Checkout.SessionCreateParams["line_items"] = [
          {
            price_data: {
              currency: (restaurant.currency || "usd").toLowerCase(),
              product_data: {
                name: checkoutLineName(order.order_number, parsed.data.order_type, en),
              },
              unit_amount: Math.round(total * 100),
            },
            quantity: 1,
          },
        ];

        // Direct charge: el pago nace en la cuenta Stripe del restaurante, que
        // paga las tarifas de Stripe y responde por reembolsos y disputas.
        // Se guarda en el pedido qué cuenta lo cobra ANTES de crear la sesión:
        // el webhook solo acepta el pago si viene de esa cuenta, y los
        // reembolsos se emiten ahí. Si falla, el catch de abajo deshace el pedido.
        const { error: acctErr } = await adminDb
          .from("orders")
          .update({ stripe_account_id: connectedAccount })
          .eq("id", order.id);
        if (acctErr) throw new Error(`could not save stripe_account_id: ${acctErr.message}`);

        const sessionParams: import("stripe").Stripe.Checkout.SessionCreateParams =
          {
            line_items: lineItems,
            mode: "payment",
            // Solo tarjeta (Apple Pay / Google Pay entran acá), igual que
            // /api/payments/checkout. Sin esto Checkout usa los métodos
            // dinámicos del dashboard: uno asíncrono (ACH) puede confirmarse
            // después de cancelado el pedido. Desde la API endive (stripe 23)
            // `payment_method_types` ya no existe y da 400: el reemplazo filtra
            // los métodos que la cuenta tiene activos y deja solo tarjeta.
            allowed_payment_method_types: ["card"],
            // custToken (solo lectura): el token del driver permite cambiar el estado
            // del pedido y no debe quedar en Stripe ni en el historial del cliente.
            success_url: `${appUrl}/${restaurant.slug}/orden/${order.order_number}?paid=true&t=${custToken}`,
            cancel_url: `${appUrl}/${restaurant.slug}/orden/${order.order_number}?paid=false&t=${custToken}`,
            metadata: { order_id: order.id, order_number: order.order_number },
            payment_intent_data: {
              metadata: {
                order_id: order.id,
                order_number: order.order_number,
                // La propina se ve aparte en el panel de Stripe del restaurante.
                ...(tipAmt > 0 ? { tip_amount: tipAmt.toFixed(2) } : {}),
              },
            },
          };
        if (!payInStore) {
          const session = await createBrandedCheckoutSession(
            stripe,
            sessionParams,
            checkoutBranding({ name: restaurant.name, logo_url: restStripe?.logo_url, config_overrides: restStripe?.config_overrides }),
            { stripeAccount: connectedAccount, idempotencyKey: `order-session:${order.id}` },
          );
          stripeUrl = session.url;
        }
      } catch (stripeErr) {
        const errMsg =
          stripeErr instanceof Error ? stripeErr.message : String(stripeErr);
        logger.error("stripe session creation failed — rolling back order", {
          order_id: order.id,
          error: errMsg,
        });

        // Roll back: delete the order so the customer doesn't see a pending order
        // with no payment URL. They can retry cleanly from the cart.
        releasePromo();
        const { error: rbErr } = await adminDb
          .from("orders")
          .delete()
          .eq("id", order.id);
        if (rbErr) {
          logger.error(
            "rollback delete failed after Stripe error — marking cancelled",
            {
              order_id: order.id,
              delete_error: rbErr.message,
            },
          );
          await adminDb
            .from("orders")
            .update({
              status: "cancelled",
              notes: "[auto-cancelled: stripe session creation failed]",
            })
            .eq("id", order.id);
        }

        return NextResponse.json(
          {
            error: en
              ? "Payment could not be initialized. Please try again or choose a different payment method."
              : "No se pudo iniciar el pago. Intenta de nuevo o elige otro método de pago.",
          },
          { status: 502 },
        );
      }
    }

    // Send notifications — fire-and-forget so the order response returns
    // immediately. Vercel keeps the function alive while the promise pending,
    // up to the route's maxDuration. Errors are logged inside notifyNewOrder
    // and never bubble up here.
    //
    // notifItems is built rich (variant + modifiers + extras + notes) from the
    // in-memory maps already loaded for validation, so notifyNewOrder doesn't
    // need to re-query order_items + JOINs. Saves ~1-3s on email dispatch.
    // Pago online/wallet: el restaurante (y el email de "pedido confirmado" al
    // cliente) se entera recién cuando la pasarela confirma el cobro —
    // sendPaymentConfirmedNotifications desde el webhook. Avisar ahora haría
    // cocinar pedidos que quizá nunca se paguen.
    const awaitingPayment =
      parsed.data.payment_method === "online" ||
      parsed.data.payment_method === "wallet";
    if (!awaitingPayment) try {
      // Build a one-off product_extras name lookup. We already have extraMap
      // (id → {id, product_id, price}) but no name; one cheap query is fine.
      const extraIds = parsed.data.items.flatMap((i) =>
        (i.extras ?? []).map((e) => e.extra_id),
      );
      const extraNameMap = new Map<string, string>();
      if (extraIds.length > 0) {
        const { data: extraNamesData } = await adminDb
          .from("product_extras")
          .select("id, name")
          .in("id", Array.from(new Set(extraIds)));
        for (const e of extraNamesData ?? []) extraNameMap.set(e.id, e.name);
      }

      const notifItems = parsed.data.items.map((i) => {
        const variantName = i.variant_id
          ? variantMap.get(i.variant_id)?.name
          : undefined;
        // Como el ticket: "Cheeseburger Deluxe" y una línea por cosa (lib/modifier-lines).
        const titled = withTitle(
          productMap.get(i.product_id)?.name ?? "Producto",
          ticketLinesFor(i.modifiers ?? []) ?? [],
        );
        const modifierLabels = titled.lines.map((l) => `${l.indent ? "↳ " : ""}${l.text}`);
        const extraLabels = (i.extras ?? [])
          .map((e) => extraNameMap.get(e.extra_id) ?? "")
          .filter(Boolean);
        return {
          name: titled.name,
          qty: i.qty,
          price: i.line_total,
          variant: variantName,
          modifiers: modifierLabels.length ? modifierLabels : undefined,
          extras: extraLabels.length ? extraLabels : undefined,
          notes: i.notes || undefined,
        };
      });

      // Después de responder, con waitUntil (un `void` suelto puede cortarse al
      // terminar la función en Vercel y el email no salir).
      afterResponse(() => notifyNewOrder({
        orderId: order.id,
        orderNumber: order.order_number,
        restaurantId: restaurant_id,
        restaurantData: {
          name: restaurant.name,
          slug: restaurant.slug,
          currency: restaurant.currency,
          locale: restaurant.locale,
          notification_email: restaurant.notification_email,
          notification_whatsapp: restaurant.notification_whatsapp,
          notifications_enabled: restaurant.notifications_enabled,
          timezone: restaurant.timezone,
        },
        customerName: parsed.data.customer_name,
        customerEmail: customer_email || undefined,
        customerPhone: parsed.data.customer_phone || undefined,
        customerLocale,
        orderType: order_type || "dine_in",
        deliveryAddress: delivery_address || null,
        paymentMethod: parsed.data.payment_method || undefined,
        tableNumber: table_name || undefined,
        notes: parsed.data.notes || null,
        scheduledFor,
        includeUtensils: utensilsRequested(body.include_utensils),
        customerToken: custToken,
        total,
        items: notifItems,
      }).catch((err) => {
        logger.error("notifyNewOrder failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      }));
    } catch (err) {
      logger.error("notifyNewOrder dispatch failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    return NextResponse.json({
      order_number: order.order_number,
      order_id: order.id,
      total,
      slug: restaurant.slug,
      stripe_url: stripeUrl,
      // driver_tracking_url ya no se devuelve: daba al comensal el link del
      // driver (marcar entregado, ver datos). Solo viaja en el ticket impreso.
      // View-only token the customer uses to see their own order PII on the
      // tracker. NOT the driver token — that one never leaves the printed QR.
      tracking_token: custToken,
    });
  } catch (err) {
    captureError(err, { route: "/api/orders" });
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

function buildFirstOrderWowEmail(
  restaurantName: string,
  dashUrl: string,
  en = false,
): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#050505;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:520px;margin:0 auto;padding:40px 20px;">
    <div style="text-align:center;margin-bottom:32px;">
      <h1 style="font-size:22px;font-weight:800;color:#10b981;margin:0;">MENIUS</h1>
    </div>
    <div style="background:#0a0a0a;border-radius:20px;overflow:hidden;border:1px solid rgba(16,185,129,0.2);box-shadow:0 0 60px rgba(16,185,129,0.08);">
      <div style="background:linear-gradient(135deg,#059669 0%,#10b981 100%);padding:40px 32px;text-align:center;">
        <div style="font-size:56px;margin-bottom:12px;">🎉</div>
        <h2 style="color:#fff;font-size:24px;font-weight:800;margin:0 0 8px;line-height:1.2;">
          ${en ? "Your first order!" : "¡Tu primer pedido!"}
        </h2>
        <p style="color:rgba(255,255,255,0.85);font-size:15px;margin:0;">
          ${en ? `${restaurantName} is officially open for business` : `${restaurantName} está oficialmente en marcha`}
        </p>
      </div>
      <div style="padding:32px 28px;">
        <p style="margin:0 0 20px;font-size:16px;color:#f3f4f6;line-height:1.7;font-weight:500;">
          ${
            en
              ? "This is a big moment. 🏆 Your first customer just placed an order through your digital menu — the same one you set up on MENIUS."
              : "Este es un gran momento. 🏆 Tu primer cliente acaba de hacer un pedido a través de tu menú digital — el mismo que configuraste en MENIUS."
          }
        </p>
        <p style="margin:0 0 24px;font-size:15px;color:#9ca3af;line-height:1.6;">
          ${
            en
              ? "Go to your dashboard to see the order and mark it as in preparation. From here, every order adds up."
              : "Ve a tu dashboard para ver el pedido y marcarlo en preparación. A partir de aquí, cada pedido suma."
          }
        </p>
        <a href="${dashUrl}/orders" style="display:block;padding:16px;background:linear-gradient(135deg,#059669,#10b981);color:#fff;text-align:center;border-radius:14px;font-weight:700;font-size:16px;text-decoration:none;letter-spacing:-0.01em;">
          ${en ? "See my first order →" : "Ver mi primer pedido →"}
        </a>
        <div style="margin-top:24px;padding:16px;background:rgba(16,185,129,0.06);border-radius:12px;border:1px solid rgba(16,185,129,0.12);">
          <p style="margin:0;font-size:13px;color:#6ee7b7;line-height:1.6;text-align:center;">
            💡 ${
              en
                ? "Tip: enable WhatsApp notifications in Settings so you never miss an order."
                : "Tip: activa notificaciones de WhatsApp en Ajustes para no perder ningún pedido."
            }
          </p>
        </div>
      </div>
    </div>
    <p style="text-align:center;font-size:11px;color:#374151;margin-top:20px;">
      MENIUS — ${en ? "Digital menu for restaurants" : "Menú digital para restaurantes"}
    </p>
  </div>
</body>
</html>`;
}
