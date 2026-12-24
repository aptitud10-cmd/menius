/**
 * Driver status update — public endpoint (no auth).
 * Uses the per-delivery token to identify the order.
 * POST { token, action: 'picked_up' | 'at_door' | 'delivered' | 'notify_outside' }
 *
 * picked_up      → sets driver_picked_up_at, notifies customer "Your order is on its way"
 * at_door        → sets driver_at_door_at, notifies customer "Your driver is at the door"
 * delivered      → sets driver_delivered_at, updates order status to 'delivered', full notification stack
 * notify_outside → otro timbre "sigue en tu puerta" si el cliente no respondió (sin cambiar la base)
 * issue          → { issue: 'no_answer'|'cant_find'|'skipped'|'failed'|null } lo que eligió en
 *                  "Problema": el Counter lo ve al instante. 'failed' = "No pude entregar".
 *                  null = "me equivoqué" (lo borra). Con 'failed' acepta
 *                  { detail: 'no_show'|'bad_address'|'refused'|'damaged'|'other' }: el motivo.
 * delivered acepta { proof: 'photo'|'hand' }: cómo lo entregó.
 */
export const dynamic = "force-dynamic";

import { afterResponse } from "@/lib/server/after-response";
import { NextRequest, NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { canTransition } from "@/lib/order-state";
import { checkRateLimitAsync, getClientIP } from "@/lib/rate-limit";
import { createLogger } from "@/lib/logger";
import { broadcastOrderUpdate } from "@/lib/realtime/broadcast-order";
import { evictTokenCache } from "@/lib/tracking/token-cache";
import { UUID_RE } from "@/lib/constants";
import { pickupDriverFields } from "@/lib/orders/driver-route";
import { driverActionTime } from "@/lib/orders/driver-action-time";

const logger = createLogger("driver-status");

type DriverAction = "picked_up" | "at_door" | "delivered" | "notify_outside" | "issue";

const ALLOWED_ACTIONS: DriverAction[] = [
  "picked_up",
  "at_door",
  "delivered",
  "notify_outside",
  "issue",
];

type DriverIssue = "no_answer" | "cant_find" | "skipped" | "failed";
const ISSUES: DriverIssue[] = ["no_answer", "cant_find", "skipped", "failed"];
type FailDetail = "no_show" | "bad_address" | "refused" | "damaged" | "other";
const FAIL_DETAILS: FailDetail[] = ["no_show", "bad_address", "refused", "damaged", "other"];
/** delivery_failure_reason cuando lo marcó el repartidor (el Counter usa 'not_received'). */
const DRIVER_FAILED = "driver_failed";

export async function POST(req: NextRequest) {
  const ip = getClientIP(req);
  const rl = await checkRateLimitAsync(`driver-status:${ip}`, {
    limit: 60,
    windowSec: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await req.json().catch(() => ({}));
  const { token, action, driver, at, issue: rawIssue, proof: rawProof, detail: rawDetail } = body as {
    token?: string; action?: DriverAction; driver?: { id?: unknown; name?: unknown }; at?: unknown; issue?: unknown; proof?: unknown; detail?: unknown;
  };
  // Motivo de "No pude entregar". Opcional (versiones viejas de la app no lo mandan).
  const failDetail: FailDetail | null =
    typeof rawDetail === "string" && (FAIL_DETAILS as string[]).includes(rawDetail) ? (rawDetail as FailDetail) : null;
  // undefined = valor inválido (400); null = borrar el problema.
  const issue: DriverIssue | null | undefined = rawIssue === null ? null
    : typeof rawIssue === "string" && (ISSUES as string[]).includes(rawIssue) ? (rawIssue as DriverIssue) : undefined;
  const proof = rawProof === "photo" || rawProof === "hand" ? rawProof : null;
  // Quién lo lleva (lo eligió en "¿Quién eres?" en su teléfono). Solo se usa en picked_up.
  const driverName = typeof driver?.name === "string" ? driver.name.trim().slice(0, 60) : "";
  const driverPoolId = typeof driver?.id === "string" && UUID_RE.test(driver.id) ? driver.id : null;

  if (!token || token.length > 200)
    return NextResponse.json({ error: "token is required" }, { status: 400 });
  if (!action || !ALLOWED_ACTIONS.includes(action)) {
    return NextResponse.json(
      {
        error:
          "action must be picked_up | at_door | delivered | notify_outside | issue",
      },
      { status: 400 },
    );
  }
  if (action === "issue" && issue === undefined) {
    return NextResponse.json({ error: "issue must be no_answer | cant_find | skipped | failed | null" }, { status: 400 });
  }

  const supabase = createAdminClient();

  // Fetch the order by token
  const { data: order, error: fetchErr } = await supabase
    .from("orders")
    .select(
      "id, status, order_type, customer_phone, customer_name, customer_email, customer_locale, customer_token, order_number, restaurant_id, delivery_address, driver_token_expires_at, driver_picked_up_at, driver_at_door_at, driver_delivered_at, customer_coming_at, batch_id, driver_name, driver_issue, driver_issue_at, delivery_failure_reason, restaurants(name, locale, slug, currency, notifications_enabled)",
    )
    .eq("driver_tracking_token", token)
    .maybeSingle();

  // 404 = token inexistente o reasignado ("ya no es tuyo"); una falla de la
  // base no puede verse igual.
  if (fetchErr) {
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json(
      { error: "Order not found for this token" },
      { status: 404 },
    );
  }

  // Reject expired tokens (allow 'delivered' action even if expired so driver can still complete)
  const expiry = (order as any).driver_token_expires_at;
  if (action !== "delivered" && expiry && new Date(expiry) < new Date()) {
    return NextResponse.json({ error: "Token expired" }, { status: 410 });
  }

  // Pedido cancelado: ninguna accion del driver tiene sentido. Sin esta guarda,
  // un at_door sobre un pedido cancelado escribia el timestamp Y disparaba el
  // push "tu repartidor esta en la puerta" a un cliente al que ya le cancelaron.
  if (order.status === "cancelled") {
    return NextResponse.json(
      { error: "Order cancelled", cancelled: true },
      { status: 409 },
    );
  }

  // Pedido ya cerrado (el mostrador tocó "Entregado" o lo cerró): recogí / en la
  // puerta no tienen sentido — antes se aceptaban y podían mandar el push "tu
  // repartidor está en la puerta" a un pedido ya entregado.
  if (["delivered", "completed"].includes(order.status) && action !== "delivered" && action !== "notify_outside") {
    return NextResponse.json({ ok: true, skipped: true, closed: true, status: order.status, action });
  }

  // Block delivery-specific actions on non-delivery orders
  if (action !== "notify_outside" && (order as any).order_type !== "delivery") {
    return NextResponse.json(
      {
        error: `Action '${action}' is only valid for delivery orders. This order is '${(order as any).order_type}'.`,
      },
      { status: 409 },
    );
  }

  type RestRow = {
    name: string;
    locale: string | null;
    slug: string;
    currency: string | null;
    notifications_enabled: boolean | null;
  };
  const rawRest = (order as any).restaurants as RestRow[] | RestRow | null;
  const restaurant: RestRow | null = Array.isArray(rawRest)
    ? (rawRest[0] ?? null)
    : rawRest;

  const now = new Date().toISOString();
  // Hora del toque: un toque guardado sin señal llega minutos después; el
  // registro tiene que decir cuándo pasó, no cuándo volvió la señal.
  const when = driverActionTime(at, Date.now());
  let updateData: Record<string, unknown> = {};

  // "Recogido" una sola vez. Repetirlo con un ticket abierto (el cliente ya
  // tiene la bolsa, o alguien fotografió el ticket) permitía cambiar el nombre
  // del repartidor, correr la hora de salida y —con driver.id del equipo—
  // escribir en el pedido el teléfono de cada repartidor y leerlo después.
  if (action === "picked_up" && (order as { driver_picked_up_at?: string | null }).driver_picked_up_at) {
    return NextResponse.json({ ok: true, skipped: true, action });
  }

  if (action === "picked_up") {
    const advanceToOutForDelivery = canTransition(
      order.status,
      "out_for_delivery",
    );
    // Si la transicion no esta permitida, el pedido queda inconsistente:
    // driver_picked_up_at seteado pero status sin avanzar. El cliente no ve
    // "en camino" (su UI depende de status) y tampoco recibe la notificacion
    // de abajo, que exige status === out_for_delivery. Se loguea para que un
    // estado futuro sin la transicion no vuelva a fallar en silencio.
    // Ya en camino = el mostrador tocó "Salió" antes del escaneo: el repartidor
    // reclama el pedido (nombre al cliente y al Counter). Eso es normal.
    if (!advanceToOutForDelivery && order.status !== "out_for_delivery") {
      logger.warn("picked_up sin avance de status", {
        orderId: order.id,
        from: order.status,
      });
    }
    updateData = {
      driver_picked_up_at: when,
      updated_at: now,
      ...(advanceToOutForDelivery ? { status: "out_for_delivery" } : {}),
    };

    // El que escaneó y sale con el pedido es quien lo lleva: su nombre va al
    // seguimiento del cliente y al Counter. Sin tocar el token (el QR sigue).
    if (driverName) {
      let pool: { id: string; phone: string | null } | null = null;
      if (driverPoolId) {
        const { data } = await supabase
          .from("drivers")
          .select("id, phone")
          .eq("id", driverPoolId)
          .eq("restaurant_id", order.restaurant_id)
          .eq("is_active", true)
          .maybeSingle();
        pool = data ? { id: data.id as string, phone: (data.phone as string | null) ?? null } : null;
      }
      Object.assign(updateData, pickupDriverFields({
        name: driverName,
        prevName: (order as { driver_name?: string | null }).driver_name,
        pool,
        now,
      }));
    }
  }

  // El mostrador pudo tocar "Salió" (out_for_delivery) antes de que el
  // repartidor marcara "recogí": el pedido ya salió, así que se completa la hora
  // de recogida en vez de bloquearlo con 409.
  const alreadyOut = order.status === "out_for_delivery";
  const pickedUpFill = !(order as any).driver_picked_up_at && alreadyOut ? { driver_picked_up_at: when } : {};

  if (action === "at_door") {
    if (!(order as any).driver_picked_up_at && !alreadyOut) {
      return NextResponse.json(
        { error: "Cannot mark at_door before picked_up" },
        { status: 409 },
      );
    }
    updateData = {
      driver_at_door_at: when, updated_at: now, ...pickedUpFill,
      // Llegada nueva a la puerta: el "ya voy" de una visita anterior no cuenta.
      ...(!(order as { driver_at_door_at?: string | null }).driver_at_door_at ? { customer_coming_at: null } : {}),
    };
    // Llegó: "saltada" o "no encuentro la dirección" ya no corren.
    const prevIssue = (order as { driver_issue?: string | null }).driver_issue;
    if (prevIssue === "skipped" || prevIssue === "cant_find") Object.assign(updateData, { driver_issue: null, driver_issue_at: null });
  }

  // Lo que el repartidor eligió en "Problema". Sin tocar updated_at (es la hora
  // del último cambio de ESTADO y el pedido sigue en camino).
  if (action === "issue") {
    if (!(order as any).driver_picked_up_at && !alreadyOut) {
      return NextResponse.json({ error: "Cannot report an issue before picked_up" }, { status: 409 });
    }
    // La cola sin señal la reenvían la página y el service worker: un "No pude
    // entregar" viejo que llega después de "Me equivoqué" no lo vuelve a marcar.
    // driver_issue_at = hora del último cambio de problema (también al borrarlo).
    const lastAt = (order as { driver_issue_at?: string | null }).driver_issue_at;
    if (lastAt && Date.parse(lastAt) > Date.parse(when)) {
      return NextResponse.json({ ok: true, skipped: true, action });
    }
    const failedByDriver = (order as { delivery_failure_reason?: string | null }).delivery_failure_reason === DRIVER_FAILED;
    updateData = {
      driver_issue: issue,
      driver_issue_at: when,
      // "No pude entregar" usa la marca que ya leen la ruta (deja de contar como
      // parada antes de los demás) y el reporte de la mañana. Al desmarcarlo se
      // borra solo si la puso el repartidor (no la del Counter).
      ...(issue === "failed"
        ? { delivery_failed_at: when, delivery_failure_reason: DRIVER_FAILED, driver_failure_detail: failDetail }
        : failedByDriver ? { delivery_failed_at: null, delivery_failure_reason: null, driver_failure_detail: null } : {}),
      ...pickedUpFill,
    };
  }

  // Otro timbre al cliente si sigue sin responder (mismas reglas y límites que
  // la consulta de cada 30 s: ver lib/notifications/door-ring.ts).
  if (action === "notify_outside") {
    const { maybeRingDoorAgain } = await import("@/lib/notifications/door-ring");
    const rang = await maybeRingDoorAgain(order as unknown as import("@/lib/notifications/door-ring").DoorRingOrder);
    return NextResponse.json({ ok: true, action, rang });
  }

  if (action === "delivered") {
    if (!(order as any).driver_picked_up_at && !alreadyOut && order.status !== "delivered") {
      return NextResponse.json(
        { error: "Cannot mark delivered before picked_up" },
        { status: 409 },
      );
    }
    // Guard delivered/cancelled orders. Already-delivered is idempotent (200);
    // any other invalid source state is a real conflict (409) so a buggy driver
    // app surfaces the rejection instead of silently treating it as success.
    if (!canTransition(order.status, "delivered")) {
      if (order.status === "delivered") {
        return NextResponse.json({ ok: true, skipped: true, action });
      }
      return NextResponse.json(
        {
          error: `Cannot transition from ${order.status} to delivered`,
          action,
        },
        { status: 409 },
      );
    }
    // Single update: status + timestamp together
    // Double-filter by token + id — prevents a guessed id from updating a different order
    const { data: changedRows, error: statusErr } = await supabase
      .from("orders")
      .update({
        status: "delivered", driver_delivered_at: when, updated_at: now, ...pickedUpFill,
        ...(proof ? { delivery_proof: proof } : {}),
        // Entregado al final: el problema que hubiera ya no corre.
        driver_issue: null, driver_issue_at: null,
        ...((order as { delivery_failure_reason?: string | null }).delivery_failure_reason === DRIVER_FAILED
          ? { delivery_failed_at: null, delivery_failure_reason: null, driver_failure_detail: null } : {}),
      })
      .eq("driver_tracking_token", token)
      .eq("id", order.id)
      // Dos "entregado" a la vez (el envío al ocultar la página y el reenvío de
      // la cola sin señal): solo el primero cambia la fila y avisa al cliente.
      .eq("status", order.status)
      .select("id");

    if (statusErr)
      return NextResponse.json({ error: statusErr.message }, { status: 500 });
    if (!changedRows?.length) {
      // Otro cambió el estado entre la lectura y la escritura. Si fue otro
      // "entregado", no pasa nada; si lo cancelaron, el teléfono tiene que saberlo.
      const { data: fresh } = await supabase
        .from("orders").select("status").eq("id", order.id).maybeSingle();
      if (!fresh || fresh.status === "delivered" || fresh.status === "completed") {
        return NextResponse.json({ ok: true, skipped: true, action });
      }
      return NextResponse.json(
        { error: `Cannot transition from ${fresh.status} to delivered`, action, cancelled: fresh.status === "cancelled" },
        { status: 409 },
      );
    }

    // Historial de estados (Counter → "Historial"): el paso a entregado desde
    // el link del repartidor no quedaba anotado (prueba 7, #004, 2026-12-16).
    {
      const { error: histErr } = await supabase
        .from("order_status_history")
        .insert({ order_id: order.id, from_status: order.status, to_status: "delivered", note: null });
      if (histErr) logger.warn("status history insert failed (driver delivered)", { orderId: order.id, error: histErr.message });
    }

    // Broadcast to customer tracking page immediately (no-RLS broadcast channel).
    broadcastOrderUpdate(order.id, "delivered").catch(() => {});

    // Evict Redis token cache — driver can no longer send location pings
    evictTokenCache(token.slice(0, 16)).catch(() => {});

    // Ruta: los clientes de las paradas siguientes tienen una parada menos
    // antes de la suya. Solo se les avisa que refresquen (sin datos de este).
    const batchId = (order as { batch_id?: string | null }).batch_id;
    if (batchId) {
      afterResponse(async () => {
        const { data: mates } = await supabase
          .from("orders")
          .select("id, status")
          .eq("batch_id", batchId)
          .neq("id", order.id)
          .not("status", "in", '("delivered","completed","cancelled")');
        for (const m of mates ?? []) await broadcastOrderUpdate(m.id as string, m.status as string).catch(() => {});
      });
    }

    // Push ANTES de responder (tope 4 s): lo de después de responder se
    // congelaba en Vercel (12-24). El email sigue después: el repartidor no espera.
    const { sendStatusPush } = await import("@/lib/notifications/order-notifications");
    await sendStatusPush({
      orderId: order.id,
      orderNumber: order.order_number,
      restaurantId: order.restaurant_id,
      status: "delivered",
      orderType: (order as any).order_type || undefined,
    });
    after(async () => {
      const { notifyStatusChange } =
        await import("@/lib/notifications/order-notifications");
      await notifyStatusChange({
        pushAlreadySent: true,
        orderId: order.id,
        orderNumber: order.order_number,
        restaurantId: order.restaurant_id,
        status: "delivered",
        customerName: order.customer_name,
        customerEmail: (order as any).customer_email || undefined,
        customerPhone: order.customer_phone || undefined,
        orderType: (order as any).order_type || undefined,
        deliveryAddress: (order as any).delivery_address || undefined,
      });
    });

    return NextResponse.json({ ok: true, action });
  }

  // Update driver fields (picked_up / at_door / issue — delivered handled above)
  if (Object.keys(updateData).length > 0) {
    const { data: updated, error: updateErr } = await supabase
      .from("orders")
      .update(updateData)
      .eq("driver_tracking_token", token)
      .eq("id", order.id)
      .select("id")
      .maybeSingle();

    if (updateErr)
      return NextResponse.json({ error: updateErr.message }, { status: 500 });

    // Only broadcast if the row was actually updated (prevents duplicate events on concurrent requests)
    if (updated) {
      const newStatus =
        (updateData.status as string | undefined) ?? order.status;
      broadcastOrderUpdate(order.id, newStatus).catch(() => {});

      // "No pude entregar" (o desmarcarlo) cambia cuántas paradas tienen delante
      // los demás clientes de la ruta: que refresquen.
      const mateBatch = (order as { batch_id?: string | null }).batch_id;
      if (action === "issue" && mateBatch && (issue === "failed" || (order as { driver_issue?: string | null }).driver_issue === "failed")) {
        afterResponse(async () => {
          const { data: mates } = await supabase
            .from("orders")
            .select("id, status")
            .eq("batch_id", mateBatch)
            .neq("id", order.id)
            .not("status", "in", '("delivered","completed","cancelled")');
          for (const m of mates ?? []) await broadcastOrderUpdate(m.id as string, m.status as string).catch(() => {});
        });
      }

      // Customer notifications — the broadcast only reaches an open tracker tab.
      // picked_up → full stack (email + push) as "out for delivery".
      // at_door → push only; an email is useless when the driver is at the door.
      if (action === "picked_up" && updateData.status === "out_for_delivery") {
        const { sendStatusPush } = await import("@/lib/notifications/order-notifications");
        await sendStatusPush({
          orderId: order.id,
          orderNumber: order.order_number,
          restaurantId: order.restaurant_id,
          status: "out_for_delivery",
          orderType: (order as any).order_type || undefined,
          customerLocale: (order as any).customer_locale || undefined,
        });
        after(async () => {
          const { notifyStatusChange } =
            await import("@/lib/notifications/order-notifications");
          await notifyStatusChange({
            pushAlreadySent: true,
            orderId: order.id,
            orderNumber: order.order_number,
            restaurantId: order.restaurant_id,
            status: "out_for_delivery",
            customerName: order.customer_name,
            customerEmail: (order as any).customer_email || undefined,
            customerPhone: order.customer_phone || undefined,
            customerLocale: (order as any).customer_locale || undefined,
            orderType: (order as any).order_type || undefined,
            deliveryAddress: (order as any).delivery_address || undefined,
          });
        });
      }

      // Only the FIRST at_door (the endpoint is token-public and overwrites the
      // timestamp on retries), and only if the restaurant has notifications on
      // (notifyStatusChange checks this internally; this direct path must too).
      if (
        action === "at_door" &&
        restaurant &&
        restaurant.notifications_enabled !== false &&
        !(order as any).driver_at_door_at
      ) {
        // Se ESPERA antes de responder (tope 4 s): después de responder Vercel
        // congelaba la función y el aviso salía tarde o nunca (12-24).
        await Promise.race([
          import("@/lib/notifications/push")
          .then(async ({ sendPushToOrder, sendExpoPushToOrder, getStatusPushPayload }) => {
            const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://menius.app";
            // Con la llave del cliente: sin ella el push abría la página sin mapa ni repartidor.
            const custToken = (order as { customer_token?: string | null }).customer_token;
            const trackUrl = `${appUrl}/${restaurant.slug}/orden/${order.order_number}${custToken ? `?t=${custToken}` : ''}`;
            const locale = (order as any).customer_locale || restaurant.locale || "es";
            const payload = getStatusPushPayload("at_door", order.order_number, restaurant.name, trackUrl, locale, (order as any).order_type || undefined);
            await Promise.allSettled([
              sendPushToOrder(order.id, payload),
              sendExpoPushToOrder(order.id, payload),
            ]);
          })
          .catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 4000)),
        ]);
      }
    }
  }

  return NextResponse.json({ ok: true, action });
}
