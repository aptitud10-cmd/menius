import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createDashboardNotification } from './dashboard-notifications';
import { sendEmail, type OrderEmailItem } from './email';
import { buildOwnerOrderEmail, ownerChargeLines } from './owner-order-email';
import {
  buildReceiptEmail, buildEtaEmail, buildReadyEmail, buildOnTheWayEmail, buildCancelledEmail,
  deliveryTravelMinutes, customerEmailKind, arrivalWindow, type CustomerEmailKind,
} from './customer-email';
import { loadCustomerEmailOrder, sendCustomerEmail } from './customer-email-data';
import { readCardLabel } from '@/lib/payments/card-label';
import { formatPrice } from '@/lib/utils';
import { createLogger } from '@/lib/logger';
import { orderItemModLines, withTitle } from '@/lib/modifier-lines';
import { fetchStopsAhead, MINUTES_PER_STOP_AHEAD } from '@/lib/orders/driver-route';

const logger = createLogger('order-notifications');

interface RestaurantNotificationData {
  id?: string;
  name: string;
  slug: string;
  currency?: string | null;
  locale?: string | null;
  notification_whatsapp?: string | null;
  notification_email?: string | null;
  notifications_enabled?: boolean | null;
  /** IANA, p. ej. America/New_York: la hora del email al dueño. */
  timezone?: string | null;
}

interface OrderNotificationPayload {
  orderId: string;
  orderNumber: string;
  restaurantId: string;
  restaurantData?: RestaurantNotificationData;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  customerLocale?: string; // customer's session locale (overrides restaurant.locale for customer-facing comms)
  orderType?: string;
  deliveryAddress?: string | null;
  paymentMethod?: string;
  tableNumber?: string | null;
  notes?: string | null;
  /** ISO time of a scheduled order; null = as soon as possible. */
  scheduledFor?: string | null;
  includeUtensils?: boolean;
  /** View-only customer_token — appended to tracking links so the customer sees
   *  their own PII (address/name) when opening from their email. */
  customerToken?: string;
  total: number;
  items: { name: string; qty: number; price: number; variant?: string; modifiers?: string[]; extras?: string[]; notes?: string }[];
}

interface OrderItemRow {
  qty: number;
  unit_price: number;
  line_total: number;
  notes: string | null;
  products: { name: string } | null;
  product_variants: { name: string } | null;
  order_item_extras: { price: number; product_extras: { name: string } | null }[];
  order_item_modifiers: { group_name: string; option_name: string; price_delta: number }[];
  modifier_lines: unknown;
}

/** Fetch rich order items (with variants, modifiers, extras) from the DB. */
async function fetchRichItems(orderId: string, currency: string): Promise<OrderEmailItem[]> {
  try {
    const adminDb = createAdminClient();
    const { data: rows } = await adminDb
      .from('order_items')
      .select(`
        qty, unit_price, line_total, notes, modifier_lines,
        products ( name ),
        product_variants ( name ),
        order_item_extras ( price, product_extras ( name ) ),
        order_item_modifiers ( group_name, option_name, price_delta )
      `)
      .eq('order_id', orderId);

    if (!rows) return [];

    return (rows as unknown as OrderItemRow[]).map((row) => {
      // Una línea por cosa con su precio, como el ticket (lib/modifier-lines).
      const { name, lines } = withTitle(row.products?.name ?? 'Item', orderItemModLines(row));
      const modifiers: string[] = lines.map((l) =>
        `${l.indent ? '↳ ' : ''}${l.text}${l.price > 0 ? ` (+${formatPrice(l.price, currency)})` : ''}`,
      );
      const extras: string[] = (row.order_item_extras ?? [])
        .filter((e) => e.product_extras?.name)
        .map((e) => {
          const extraPrice = Number(e.price);
          return extraPrice > 0
            ? `${e.product_extras!.name} (+${formatPrice(extraPrice, currency)})`
            : e.product_extras!.name;
        });

      return {
        name,
        qty: row.qty,
        price: formatPrice(Number(row.line_total), currency),
        variant: row.product_variants?.name ?? undefined,
        modifiers: modifiers.length ? modifiers : undefined,
        extras: extras.length ? extras : undefined,
        notes: row.notes ?? undefined,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Send notifications when a new order is created.
 * - Email to customer (if email provided & Resend configured)
 * - Email to restaurant owner (if notification_email configured)
 * - In-app dashboard notification
 * Non-blocking — errors are logged but don't affect the order flow.
 */
export async function notifyNewOrder(payload: OrderNotificationPayload) {
  const { orderId, orderNumber, restaurantId, restaurantData, customerName, customerEmail, customerPhone, orderType, deliveryAddress, tableNumber, notes, scheduledFor, total, items } = payload;

  try {
    let restaurant = restaurantData ?? null;

    if (!restaurant) {
      const adminDb = createAdminClient();
      const { data } = await adminDb
        .from('restaurants')
        .select('name, slug, currency, locale, notification_whatsapp, notification_email, notifications_enabled, timezone')
        .eq('id', restaurantId)
        .maybeSingle();
      restaurant = data;
    }

    if (!restaurant) return;

    const currency = restaurant.currency ?? 'MXN';
    const totalFormatted = formatPrice(total, currency);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    const restaurantLocale = restaurant.locale ?? 'es';
    // El email al cliente toma su idioma del pedido (customer-email-data); este es el del dueño.
    const locale = restaurantLocale;
    const en = locale === 'en';
    const notificationsOn = restaurant.notifications_enabled !== false;

    // Use rich items from the caller when available — saves a JOIN query.
    // Caller is the order-creation route, which already has all data in
    // memory from the validation pass. fetchRichItems is only used when the
    // caller can't pre-build the rich shape (e.g. legacy paths).
    const itemsAreRich = items.some(
      (i) => i.variant !== undefined || i.modifiers !== undefined || i.extras !== undefined,
    );
    const richItems: OrderEmailItem[] = itemsAreRich || !orderId
      ? items.map(i => ({
          name: i.name,
          qty: i.qty,
          price: formatPrice(i.price, currency),
          variant: i.variant,
          modifiers: i.modifiers,
          extras: i.extras,
          notes: i.notes,
        }))
      : await fetchRichItems(orderId, currency);

    const emailJobs: Promise<boolean>[] = [];
    // Una sola lectura para el recibo del cliente y el desglose del dueño.
    let loaded: ReturnType<typeof loadCustomerEmailOrder> | null = null;
    const loadOrder = () => (loaded ??= loadCustomerEmailOrder(orderId));

    // Recibo al cliente (email 1 de 3), con el desglose leído de la base.
    if (notificationsOn && customerEmail && orderId) {
      emailJobs.push((async () => {
        const order = await loadOrder();
        if (!order?.customerEmail) return false;
        const ok = await sendCustomerEmail(order, buildReceiptEmail(order.ctx));
        await logNotification(orderId, restaurantId, 'email_receipt', { channel: 'email', success: ok });
        return ok;
      })());
    }

    // New order alert to restaurant owner
    if (notificationsOn && restaurant.notification_email) {
      // Estos pedidos los cobra el restaurante (efectivo / al recoger / en la mesa):
      // los online avisan al pagarse, en sendPaymentConfirmedNotifications.
      const to = restaurant.notification_email;
      emailJobs.push((async () => {
        const full = orderId ? await loadOrder().catch(() => null) : null;
        const owner = buildOwnerOrderEmail({
          orderNumber,
          restaurantName: restaurant.name,
          customerName,
          customerPhone,
          customerEmail,
          orderType: orderType ?? 'dine_in',
          deliveryAddress,
          total: totalFormatted,
          items: richItems,
          charges: full ? ownerChargeLines(full.ctx, en) : undefined,
          dashboardUrl: `${appUrl}/app/orders`,
          notes,
          tableNumber,
          scheduledFor,
          paid: false,
          locale,
          timezone: restaurant.timezone ?? undefined,
        });
        return sendEmail({ to, subject: owner.subject, html: owner.html });
      })());
    }

    if (emailJobs.length > 0) {
      // allSettled: si falla el recibo, el aviso al dueño igual termina de salir.
      for (const r of await Promise.allSettled(emailJobs)) {
        if (r.status === 'rejected') {
          logger.error('Failed to send new order emails', { error: r.reason instanceof Error ? r.reason.message : String(r.reason), restaurantId, orderNumber });
        }
      }
    }

    // In-app dashboard notification (fire-and-forget)
    createDashboardNotification({
      restaurantId,
      type: 'new_order',
      title: en ? `New order #${orderNumber}` : `Nuevo pedido #${orderNumber}`,
      body: `${customerName} — ${totalFormatted}`,
      actionUrl: '/app/orders',
      metadata: { order_id: orderId, order_number: orderNumber },
    }).catch((err) => {
      logger.error('Failed to create dashboard notification', { error: err instanceof Error ? err.message : String(err), restaurantId, orderNumber });
    });
  } catch (err) {
    logger.error('Error sending new order notifications', { error: err instanceof Error ? err.message : String(err), restaurantId, orderNumber });
  }
}

export interface NotifyStatusResult {
  channel: 'email' | 'none';
  success: boolean;
  error?: string;
}

/** Write a row to order_notification_log. Non-blocking — never throws. */
async function logNotification(
  orderId: string | undefined,
  restaurantId: string,
  event: string,
  result: NotifyStatusResult,
) {
  if (!orderId) return;
  try {
    const adminDb = createAdminClient();
    // { error } MUST be read: supabase-js never throws on DB errors, and the
    // review-request email dedupe in cron/email-automations depends on this
    // log actually being written — a silent failure means duplicate emails.
    const { error } = await adminDb.from('order_notification_log').insert({
      order_id: orderId,
      restaurant_id: restaurantId,
      event,
      channel: result.channel,
      success: result.success,
      error_code: result.error ?? null,
    });
    if (error) {
      logger.error('order_notification_log insert failed', { orderId, event, error: error.message });
    }
  } catch { /* non-critical — logging must never break the happy path */ }
}

/** Envía (una sola vez por pedido, salvo reenvío) el email de un estado. */
async function sendStatusEmail(opts: {
  orderId: string;
  restaurantId: string;
  kind: CustomerEmailKind;
  estimatedMinutes?: number;
  etaUpdate?: boolean;
  allowRepeat?: boolean;
}): Promise<NotifyStatusResult> {
  const { orderId, restaurantId, kind } = opts;
  const event = `email_${kind}`;
  if (!opts.allowRepeat) {
    const { data: prior } = await createAdminClient()
      .from('order_notification_log')
      .select('id')
      .eq('order_id', orderId)
      .eq('event', event)
      .eq('success', true)
      .limit(1);
    if (prior && prior.length > 0) return { channel: 'none', success: true, error: 'email_already_sent' };
    // Dos cambios casi juntos (confirmed → preparing en el KDS) no deben mandar
    // dos emails: el primero toma el turno por 2 minutos.
    const { checkRateLimitAsync } = await import('@/lib/rate-limit');
    const turn = await checkRateLimitAsync(`cust-email:${orderId}:${kind}`, { limit: 1, windowSec: 120 });
    if (!turn.allowed) return { channel: 'none', success: true, error: 'email_in_flight' };
  }

  const order = await loadCustomerEmailOrder(orderId);
  if (!order?.customerEmail) return { channel: 'none', success: false, error: 'no_contact_info' };

  const now = Date.now();
  const travelMs = deliveryTravelMinutes(order.restaurantCoords, order.deliveryCoords) * 60_000;
  let email;
  let etaWindowEvent: string | null = null;
  if (kind === 'eta') {
    // Misma hora que el seguimiento: aceptación (prepared_at) + minutos totales.
    // Sin hora de aceptación (confirmed desde el KDS), cuenta desde ahora.
    let readyAtMs: number | null = null;
    const accepted = Date.parse(order.preparedAt ?? '');
    if (Number.isFinite(accepted) && order.estimatedReadyMinutes && order.estimatedReadyMinutes > 0) {
      readyAtMs = Math.max(accepted + order.estimatedReadyMinutes * 60_000 + (order.etaOffsetSeconds ?? 0) * 1000, now);
    } else if (opts.estimatedMinutes != null && opts.estimatedMinutes > 0) {
      readyAtMs = now + opts.estimatedMinutes * 60_000;
    } else if (order.estimatedReadyMinutes && order.estimatedReadyMinutes > 0) {
      readyAtMs = now + order.estimatedReadyMinutes * 60_000;
    }
    let arrivalMs = order.ctx.orderType === 'delivery' && readyAtMs != null ? readyAtMs + travelMs : null;
    // Scheduled order: never promise it before the time the customer chose.
    const scheduledMs = Date.parse(order.ctx.scheduledFor ?? '');
    if (Number.isFinite(scheduledMs) && scheduledMs > now) {
      if (order.ctx.orderType === 'delivery') {
        arrivalMs = Math.max(arrivalMs ?? scheduledMs, scheduledMs);
        readyAtMs = arrivalMs - travelMs;
      } else {
        readyAtMs = Math.max(readyAtMs ?? scheduledMs, scheduledMs);
      }
    }
    // La ventana que ve el cliente queda anotada. Un "Nueva hora" sale solo si
    // la ventana es MÁS TARDE que la última avisada (Pedro 2026-12-16: −5 y +5
    // mandaban "la cocina necesita unos minutos más" con la MISMA hora del
    // primero). Un recorte tampoco se avisa: el cliente llega antes y espera.
    const shownMs = order.ctx.orderType === 'delivery' && arrivalMs != null ? arrivalMs : readyAtMs;
    // Pickup/mesa: la ventana no empieza antes de la aceptación (igual que el seguimiento).
    const acceptedAtMs = order.ctx.orderType === 'delivery' ? null : Number.isFinite(accepted) ? accepted : now;
    const windowStart = shownMs != null ? arrivalWindow(shownMs, acceptedAtMs).start : null;
    if (windowStart != null) etaWindowEvent = `eta_window:${windowStart}`;
    if (opts.etaUpdate && windowStart != null) {
      const { data: last } = await createAdminClient()
        .from('order_notification_log')
        .select('event')
        .eq('order_id', orderId)
        .like('event', 'eta_window:%')
        .eq('success', true)
        .order('created_at', { ascending: false })
        .limit(1);
      const lastStart = Number(String(last?.[0]?.event ?? '').slice('eta_window:'.length));
      if (Number.isFinite(lastStart) && lastStart > 0 && windowStart <= lastStart) {
        return { channel: 'none', success: true, error: 'eta_window_not_later' };
      }
    }
    email = buildEtaEmail(order.ctx, { readyAtMs, arrivalMs, isUpdate: opts.etaUpdate, acceptedAtMs });
  } else if (kind === 'ready' || kind === 'ready_reminder') {
    email = buildReadyEmail(order.ctx, { reminder: kind === 'ready_reminder' });
  } else if (kind === 'on_the_way') {
    // Same window as the tracker: a driver with other deliveries first adds
    // MINUTES_PER_STOP_AHEAD per stop. Without it the 2nd customer on a route
    // was promised 12:25–12:35 while their tracker said 1:10–1:20.
    const stops = await fetchStopsAhead(createAdminClient(), {
      id: order.orderId,
      status: order.status,
      batch_id: order.batchId,
      batch_seq: order.batchSeq,
      driver_at_door_at: order.driverAtDoorAt,
    });
    const arrivalMs = now + travelMs + stops * MINUTES_PER_STOP_AHEAD * 60_000;
    email = buildOnTheWayEmail(order.ctx, { arrivalMs, driverName: order.driverName });
  } else {
    email = buildCancelledEmail(order.ctx, { reason: order.cancellationReason, refunded: order.paymentStatus === 'refunded', refundPending: order.paymentStatus === 'paid' });
  }
  const ok = await sendCustomerEmail(order, email);
  await logNotification(orderId, restaurantId, event, { channel: 'email', success: ok });
  if (ok && etaWindowEvent) await logNotification(orderId, restaurantId, etaWindowEvent, { channel: 'email', success: true });
  return { channel: 'email', success: ok };
}

const TERMINAL_PUSH_STATUSES = ['delivered', 'completed', 'cancelled'];

/** Manda el push del estado (web + app) y, en estado final, borra las suscripciones. */
async function pushStatusToOrder(p: {
  orderId: string;
  orderNumber: string;
  status: string;
  orderType?: string;
  restaurant: { name: string; slug: string };
  locale: string;
  custToken: string | null;
  /** Minutos para estar listo contados desde AHORA (solo "preparing" al aceptar). */
  etaMinutes?: number | null;
}): Promise<void> {
  try {
    const { sendPushToOrder, sendExpoPushToOrder, getStatusPushPayload } = await import('./push');
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
    const trackUrl = `${appUrl}/${p.restaurant.slug}/orden/${p.orderNumber}${p.custToken ? `?t=${p.custToken}` : ''}`;
    const payload = getStatusPushPayload(p.status, p.orderNumber, p.restaurant.name, trackUrl, p.locale, p.orderType, p.etaMinutes);
    const logPushErr = (channel: string) => (err: unknown) =>
      logger.warn('push failed', { channel, orderId: p.orderId, status: p.status, error: err instanceof Error ? err.message : String(err) });
    await Promise.allSettled([
      sendPushToOrder(p.orderId, payload).catch(logPushErr('web')),
      // App MENIUS de clientes: los teléfonos suscritos a ESTE pedido.
      sendExpoPushToOrder(p.orderId, payload).catch(logPushErr('expo')),
    ]);
    // Estado final: se borran las suscripciones DESPUÉS de mandar (si no, el
    // borrado le ganaba al select y el aviso final no salía).
    if (TERMINAL_PUSH_STATUSES.includes(p.status)) {
      const adminDb = createAdminClient();
      await Promise.allSettled([
        adminDb.from('push_subscriptions').delete().eq('order_id', p.orderId),
        adminDb.from('app_order_push').delete().eq('order_id', p.orderId),
      ]);
    }
  } catch (err) {
    logger.warn('push module failed', { orderId: p.orderId, error: err instanceof Error ? err.message : String(err) });
  }
}

/**
 * Push del cambio de estado ANTES de responder (12-24).
 *
 * En Vercel el trabajo "después de responder" (after / waitUntil) se congelaba
 * en el Counter y el aviso llegaba 1-2 min tarde o nunca. El push es lo único
 * que tiene que ser instantáneo: quien llama lo ESPERA (con tope) y después
 * llama a notifyStatusChange con pushAlreadySent para el email.
 * Nunca lanza. Respeta notifications_enabled del restaurante.
 */
export async function sendStatusPush(params: {
  orderId: string;
  orderNumber: string;
  restaurantId: string;
  status: string;
  orderType?: string;
  customerLocale?: string;
  /** Al aceptar: minutos para estar listo (la hora corre desde ahora). */
  etaMinutes?: number | null;
  /** Tope en ms: el botón no espera más que esto. */
  timeoutMs?: number;
}): Promise<void> {
  const work = (async () => {
    try {
      const adminDb = createAdminClient();
      const [{ data: restaurant }, { data: orderRow }] = await Promise.all([
        adminDb.from('restaurants').select('name, slug, locale, notifications_enabled').eq('id', params.restaurantId).maybeSingle(),
        adminDb.from('orders').select('customer_locale, customer_token').eq('id', params.orderId).maybeSingle(),
      ]);
      if (!restaurant || restaurant.notifications_enabled === false) return;
      const row = orderRow as { customer_locale?: string | null; customer_token?: string | null } | null;
      await pushStatusToOrder({
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        status: params.status,
        orderType: params.orderType,
        restaurant: { name: restaurant.name, slug: restaurant.slug },
        locale: params.customerLocale ?? row?.customer_locale ?? restaurant.locale ?? 'es',
        custToken: row?.customer_token ?? null,
        etaMinutes: params.status === 'preparing' ? params.etaMinutes : null,
      });
    } catch (err) {
      logger.warn('sendStatusPush failed', { orderId: params.orderId, error: err instanceof Error ? err.message : String(err) });
    }
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<void>((resolve) => { timer = setTimeout(resolve, params.timeoutMs ?? 4000); });
  await Promise.race([work, cap]);
  if (timer) clearTimeout(timer);
}

/**
 * Send notifications when order status changes.
 * Returns the primary channel used and whether it succeeded.
 */
export async function notifyStatusChange(params: {
  orderId?: string;
  orderNumber: string;
  restaurantId: string;
  status: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  customerLocale?: string; // customer's preferred language, falls back to restaurant locale
  orderType?: string;
  deliveryAddress?: string;
  estimatedMinutes?: number;
  /** Reenvío a propósito (botón "reenviar" o aviso de hora nueva). */
  allowRepeat?: boolean;
  /** La cocina cambió la hora: el email dice "Nueva hora". */
  etaUpdate?: boolean;
  /** El push ya salió con sendStatusPush antes de responder: no repetirlo. */
  pushAlreadySent?: boolean;
}): Promise<NotifyStatusResult> {
  const { orderId, orderNumber, restaurantId, status, customerEmail, customerLocale, orderType, estimatedMinutes, allowRepeat, etaUpdate, pushAlreadySent } = params;

  try {
    const adminDb = createAdminClient();

    // Candado: el mismo aviso de estado sale UNA vez por pedido. Sin esto, un
    // cron o un doble toque mandaba el mismo email en bucle (42 de ~90 emails
    // a clientes en oct-nov 2026 fueron repetidos).
    if (orderId && !allowRepeat) {
      const { data: prior } = await adminDb
        .from('order_notification_log')
        .select('id')
        .eq('order_id', orderId)
        .eq('event', status)
        .eq('success', true)
        .limit(1);
      if (prior && prior.length > 0) {
        return { channel: 'none', success: true, error: 'already_sent' };
      }
    }

    // Apple Wallet: la tarjeta del pedido se actualiza en el iPhone (y avisa en
    // la pantalla de bloqueo). "Recogido" en pickup no avisa: la tarjeta solo
    // se apaga. Corre después de la respuesta, sin demorar el cambio de estado.
    if (orderId) {
      const silent = (status === 'completed' || status === 'delivered') && orderType !== 'delivery';
      const job = () => import('@/lib/wallet/apns').then(({ pushWalletUpdate }) => pushWalletUpdate(orderId, { silent }));
      try {
        after(job);
      } catch {
        void job().catch(() => {});
      }
    }

    const { data: restaurant } = await adminDb
      .from('restaurants')
      .select('name, slug, locale, notifications_enabled')
      .eq('id', restaurantId)
      .maybeSingle();

    if (!restaurant || restaurant.notifications_enabled === false) {
      return { channel: 'none', success: false, error: 'notifications_disabled' };
    }

    const rLocale = restaurant.locale ?? 'es';
    // Fetch stored order locale (when not provided) + the view-only customer
    // token, so email/push links open the tracker with the customer's own PII.
    let resolvedCustomerLocale = customerLocale ?? rLocale;
    let custToken: string | null = null;
    if (orderId) {
      const { data: orderRow } = await adminDb
        .from('orders')
        .select('customer_locale, customer_token')
        .eq('id', orderId)
        .maybeSingle();
      if (!customerLocale && orderRow?.customer_locale) resolvedCustomerLocale = orderRow.customer_locale;
      custToken = (orderRow as { customer_token?: string | null } | null)?.customer_token ?? null;
    }
    // Emails al cliente: solo 3 por pedido (hora exacta, listo / en camino,
    // cancelado). El resto de los estados va por seguimiento y push.
    let result: NotifyStatusResult;
    const kind = customerEmailKind(status, orderType);
    if (!kind) {
      result = { channel: 'none', success: true, error: 'no_email_for_status' };
    } else if (!customerEmail || !orderId) {
      result = { channel: 'none', success: false, error: 'no_contact_info' };
    } else {
      result = await sendStatusEmail({ orderId, restaurantId, kind, estimatedMinutes, etaUpdate, allowRepeat });
    }

    void logNotification(orderId, restaurantId, status, result);

    // Push: si quien llama ya lo mandó antes de responder (pushAlreadySent),
    // no se repite. Si no, sale acá.
    if (orderId && !pushAlreadySent) {
      await pushStatusToOrder({
        orderId, orderNumber, status, orderType,
        restaurant: { name: restaurant.name, slug: restaurant.slug },
        locale: resolvedCustomerLocale, custToken,
        // Al aceptar, prepared_at es ahora: los minutos cuentan desde ya. En un
        // cambio de hora (etaUpdate) no: ahí corren desde la aceptación.
        etaMinutes: status === 'preparing' && !etaUpdate ? estimatedMinutes : null,
      });
    }

    return result;
  } catch (err) {
    logger.error('Error sending status update', { error: err instanceof Error ? err.message : String(err) });
    return { channel: 'none', success: false, error: 'internal_error' };
  }
}

/**
 * Send notifications after a Stripe payment is confirmed.
 * - Receipt email to customer (if they have an email)
 * - "Payment confirmed" notification to restaurant owner
 * Fire-and-forget — called from the payments webhook.
 */
export async function sendPaymentConfirmedNotifications(orderId: string) {
  const adminDb = createAdminClient();

  const { data: order } = await adminDb
    .from('orders')
    .select(`
      id, restaurant_id, order_number, total, customer_name, customer_email, customer_phone,
      order_type, delivery_address, notes, table_name, scheduled_for,
      restaurants ( name, slug, currency, locale, notification_email, notifications_enabled, timezone )
    `)
    .eq('id', orderId)
    .maybeSingle();

  if (!order) return;

  type RestaurantRow = { name: string; slug: string; currency: string | null; locale: string | null; notification_email: string | null; notifications_enabled: boolean | null; timezone?: string | null };
  type OrderRow = typeof order & {
    customer_phone: string | null;
    order_type: string | null;
    delivery_address: string | null;
    notes: string | null;
    table_name: string | null;
    scheduled_for: string | null;
    restaurants: RestaurantRow[] | RestaurantRow | null;
  };
  const typedOrder = order as unknown as OrderRow;
  const rawRest = typedOrder.restaurants;
  const restaurant: RestaurantRow | null = Array.isArray(rawRest) ? (rawRest[0] ?? null) : rawRest;
  if (!restaurant) return;

  // Los pedidos online no avisan al crearse (no estaban cobrados): este es el
  // aviso de "pedido nuevo" en el panel, igual que notifyNewOrder para efectivo.
  createDashboardNotification({
    restaurantId: (order as { restaurant_id?: string }).restaurant_id ?? '',
    type: 'new_order',
    title: restaurant.locale === 'en' ? `New order #${order.order_number}` : `Nuevo pedido #${order.order_number}`,
    body: `${order.customer_name} — ${formatPrice(Number(order.total), restaurant.currency ?? 'MXN')}`,
    actionUrl: '/app/orders',
    metadata: { order_id: order.id, order_number: order.order_number },
  }).catch((err) => {
    logger.error('Failed to create dashboard notification (paid)', { error: err instanceof Error ? err.message : String(err), orderId });
  });

  const notificationsOn = restaurant.notifications_enabled !== false;
  if (!notificationsOn) return;

  const currency = restaurant.currency ?? 'MXN';
  const restaurantLocale = restaurant.locale ?? 'es';
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
  const totalFormatted = formatPrice(Number(order.total), currency);

  // Fetch rich items (variants, modifiers, extras) so the receipt shows full detail
  const emailItems: OrderEmailItem[] = await fetchRichItems(orderId, currency);

  const jobs: Promise<boolean>[] = [];
  // Una sola lectura para el recibo del cliente y el desglose del dueño.
  let loaded: ReturnType<typeof loadCustomerEmailOrder> | null = null;
  const loadOrder = () => (loaded ??= loadCustomerEmailOrder(orderId));

  // Recibo pagado al cliente (email 1 de 3 de los pedidos online).
  if (order.customer_email) {
    jobs.push((async () => {
      const full = await loadOrder();
      if (!full?.customerEmail) return false;
      // "Visa •••• 4242 · Apple Pay" arriba del recibo; null (Wompi, MP, error) → "Pagado en línea".
      const cardLabel = await readCardLabel(orderId);
      const ok = await sendCustomerEmail(full, buildReceiptEmail({ ...full.ctx, paid: true, cardLabel }));
      await logNotification(orderId, full.restaurantId, 'email_receipt', { channel: 'email', success: ok });
      return ok;
    })());
  }

  // Notification to restaurant owner
  if (restaurant.notification_email) {
    const to = restaurant.notification_email;
    jobs.push((async () => {
      const full = await loadOrder().catch(() => null);
      const owner = buildOwnerOrderEmail({
        orderNumber: order.order_number,
        restaurantName: restaurant.name,
        customerName: order.customer_name,
        customerPhone: typedOrder.customer_phone ?? undefined,
        customerEmail: order.customer_email ?? undefined,
        orderType: typedOrder.order_type ?? 'dine_in',
        deliveryAddress: typedOrder.delivery_address ?? undefined,
        notes: typedOrder.notes?.trim() || null,
        tableNumber: typedOrder.table_name ?? null,
        scheduledFor: typedOrder.scheduled_for ?? null,
        total: totalFormatted,
        items: emailItems,
        charges: full ? ownerChargeLines(full.ctx, restaurantLocale === 'en') : undefined,
        dashboardUrl: `${appUrl}/app/orders`,
        paid: true,
        locale: restaurantLocale, // owner email always in restaurant's language
        timezone: restaurant.timezone ?? undefined,
      });
      return sendEmail({ to, subject: owner.subject, html: owner.html });
    })());
  }

  if (jobs.length > 0) {
    for (const r of await Promise.allSettled(jobs)) {
      if (r.status === 'rejected') {
        logger.error('Failed to send payment confirmed emails', { error: r.reason instanceof Error ? r.reason.message : String(r.reason), orderId });
      }
    }
  }
}

