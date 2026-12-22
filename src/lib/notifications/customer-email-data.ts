/**
 * Carga, desde la base, todo lo que necesitan los emails al cliente
 * (customer-email.ts) y los envía con el remitente y el reply-to correctos.
 *
 * Columnas verificadas en supabase/schema.sql (regla 11 de CLAUDE.md).
 */
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { sendEmail } from './email';
import { cleanSenderName, type CustomerEmailCtx, type CustomerEmailItem, type BuiltEmail } from './customer-email';
import { orderItemModLines, withTitle } from '@/lib/modifier-lines';
import { getStoreOverrides } from '@/lib/store-overrides';

const logger = createLogger('customer-email');

export interface CustomerEmailOrder {
  ctx: CustomerEmailCtx;
  orderId: string;
  restaurantId: string;
  status: string;
  customerEmail: string | null;
  customerId: string | null;
  notificationsOn: boolean;
  replyTo: string | null;
  paymentStatus: string | null;
  estimatedReadyMinutes: number | null;
  /** Segundos de más/menos de un "+5" exacto (−30…30). */
  etaOffsetSeconds?: number;
  preparedAt: string | null;
  createdAt: string | null;
  driverName: string | null;
  /** Multi-stop route: same fields the tracker uses to count stops ahead. */
  batchId: string | null;
  batchSeq: number | null;
  driverAtDoorAt: string | null;
  cancellationReason: string | null;
  restaurantCoords: { lat: number | null; lng: number | null };
  deliveryCoords: { lat: number | null; lng: number | null };
}

const ORDER_SELECT = `
  id, restaurant_id, order_number, status, customer_name, customer_email, customer_locale, customer_token, customer_id,
  order_type, payment_method, payment_status, total, tax_amount, tip_amount, delivery_fee, discount_amount,
  delivery_address, delivery_lat, delivery_lng, table_name, estimated_ready_minutes, eta_offset_seconds, prepared_at, created_at, scheduled_for,
  driver_name, cancellation_reason, batch_id, batch_seq, driver_at_door_at,
  restaurants ( name, slug, address, phone, logo_url, email, notifications_enabled, timezone, currency, locale,
    tax_label, tax_rate, tax_included, latitude, longitude, brand_color )
`;

interface ItemRow {
  qty: number;
  line_total: number;
  notes: string | null;
  products: { name: string } | null;
  product_variants: { name: string } | null;
  order_item_extras: { price: number; product_extras: { name: string } | null }[];
  order_item_modifiers: { option_name: string }[];
  modifier_lines: unknown;
}

async function loadItems(orderId: string): Promise<CustomerEmailItem[]> {
  const { data, error } = await createAdminClient()
    .from('order_items')
    .select('qty, line_total, notes, modifier_lines, products ( name ), product_variants ( name ), order_item_extras ( price, product_extras ( name ) ), order_item_modifiers ( option_name )')
    .eq('order_id', orderId);
  if (error) logger.error('order items load failed', { orderId, code: error.code });
  return ((data ?? []) as unknown as ItemRow[]).map((r) => {
    // "Cheeseburger Deluxe" + "French Fries · No Lettuce", como el carrito (lib/modifier-lines).
    const { name, lines } = withTitle(r.products?.name ?? 'Item', orderItemModLines(r));
    const parts = [
      r.product_variants?.name,
      ...lines.map((l) => l.text),
      ...(r.order_item_extras ?? []).map((e) => e.product_extras?.name).filter(Boolean),
      r.notes ? `"${r.notes}"` : null,
    ].filter(Boolean) as string[];
    return {
      qty: Number(r.qty) || 1,
      name,
      detail: parts.length ? parts.join(' · ') : undefined,
      lineTotal: Number(r.line_total) || 0,
    };
  });
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
// Un reply-to inválido hace que Resend rechace el email entero (422).
const EMAIL_RE = /^[^\s@,;/<>"]+@[^\s@,;/<>"]+\.[a-z]{2,}$/i;
const validEmail = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && EMAIL_RE.test(s) ? s : null;
};
const coord = (v: unknown): number | null => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);

export async function loadCustomerEmailOrder(orderId: string): Promise<CustomerEmailOrder | null> {
  const { data, error } = await createAdminClient().from('orders').select(ORDER_SELECT).eq('id', orderId).maybeSingle();
  if (error) {
    logger.error('order load failed', { orderId, code: error.code });
    return null;
  }
  if (!data) return null;
  // El select es dinámico (string) → supabase-js no infiere el tipo.
  const o = data as unknown as Record<string, unknown> & { restaurants: Record<string, unknown> | Record<string, unknown>[] | null };
  const r = (Array.isArray(o.restaurants) ? o.restaurants[0] : o.restaurants) ?? null;
  if (!r) return null;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app';
  const slug = String(r.slug ?? '');
  const token = o.customer_token ? `?t=${o.customer_token}` : '';
  const address = (r.address as string | null) ?? null;
  const locale = (o.customer_locale as string | null) ?? (r.locale as string | null) ?? 'es';
  const items = await loadItems(orderId);
  // Solo el email público del restaurante (Ajustes). notification_email es el
  // email de login del dueño: no se expone a los clientes.
  const replyTo = validEmail(r.email);

  const ctx: CustomerEmailCtx = {
    locale: locale === 'en' ? 'en' : 'es',
    restaurant: {
      name: String(r.name ?? ''),
      address,
      phone: (r.phone as string | null) ?? null,
      logoUrl: (r.logo_url as string | null) ?? null,
      timezone: (r.timezone as string | null) ?? null,
      brandColor: (r.brand_color as string | null) ?? null,
      headerImageUrl: getStoreOverrides(slug).emailHeaderImageUrl ?? null,
    },
    orderNumber: String(o.order_number ?? ''),
    customerName: String(o.customer_name ?? ''),
    orderType: String(o.order_type ?? 'pickup'),
    trackingUrl: `${appUrl}/${slug}/orden/${o.order_number}${token}`,
    menuUrl: `${appUrl}/${slug}`,
    mapsUrl: address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name ?? ''} ${address}`)}` : null,
    paymentMethod: (o.payment_method as string | null) ?? null,
    paid: o.payment_status === 'paid',
    scheduledFor: (o.scheduled_for as string | null) ?? null,
    currency: String(r.currency ?? 'USD'),
    items,
    // discount_amount ya incluye la lealtad (order-pricing: totalDiscountAmt).
    discount: num(o.discount_amount),
    tax: num(o.tax_amount),
    taxLabel: (r.tax_label as string | null) ?? null,
    taxRate: r.tax_rate != null ? num(r.tax_rate) : null,
    taxIncluded: r.tax_included === true,
    tip: num(o.tip_amount),
    deliveryFee: num(o.delivery_fee),
    total: num(o.total),
    deliveryAddress: (o.delivery_address as string | null) ?? null,
    tableName: (o.table_name as string | null) ?? null,
    canReply: !!replyTo,
    placedAt: (o.created_at as string | null) ?? null,
  };

  return {
    ctx,
    orderId,
    restaurantId: String(o.restaurant_id ?? ''),
    status: String(o.status ?? ''),
    customerEmail: (o.customer_email as string | null) || null,
    customerId: (o.customer_id as string | null) ?? null,
    notificationsOn: r.notifications_enabled !== false,
    replyTo,
    paymentStatus: (o.payment_status as string | null) ?? null,
    estimatedReadyMinutes: o.estimated_ready_minutes != null ? num(o.estimated_ready_minutes) : null,
    etaOffsetSeconds: Number(o.eta_offset_seconds ?? 0) || 0,
    preparedAt: (o.prepared_at as string | null) ?? null,
    createdAt: (o.created_at as string | null) ?? null,
    driverName: (o.driver_name as string | null) ?? null,
    batchId: (o.batch_id as string | null) ?? null,
    batchSeq: o.batch_seq != null ? Number(o.batch_seq) : null,
    driverAtDoorAt: (o.driver_at_door_at as string | null) ?? null,
    cancellationReason: (o.cancellation_reason as string | null) ?? null,
    restaurantCoords: { lat: coord(r.latitude), lng: coord(r.longitude) },
    deliveryCoords: { lat: coord(o.delivery_lat), lng: coord(o.delivery_lng) },
  };
}

/** Envía un email al cliente con el restaurante como remitente y reply-to. */
export async function sendCustomerEmail(
  order: CustomerEmailOrder,
  email: BuiltEmail,
  extra?: { headers?: Record<string, string>; tags?: { name: string; value: string }[] },
): Promise<boolean> {
  if (!order.customerEmail) return false;
  return sendEmail({
    to: order.customerEmail,
    from: `"${cleanSenderName(order.ctx.restaurant.name)}" <orders@menius.app>`,
    replyTo: order.replyTo ?? undefined,
    subject: email.subject,
    html: email.html,
    headers: extra?.headers,
    tags: extra?.tags,
  });
}

