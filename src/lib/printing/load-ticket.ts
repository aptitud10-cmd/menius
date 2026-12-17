/**
 * Carga desde la base lo que necesita toTicketData (API impresión §3).
 * Lo usan el preview del panel y, en el Sprint 3, el GET de CloudPRNT.
 *
 * Columnas verificadas en supabase/schema.sql (regla 11 de CLAUDE.md).
 * Admin client + filtro explícito por restaurant_id: el pedido solo sale si es
 * de ESE restaurante (el que llama ya validó que el restaurante es suyo).
 */
import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import {
  toTicketData, type TicketData, type TicketKind, type TicketItemRow,
  type TicketOrderRow, type TicketRestaurantRow, type TicketRefundRow,
} from './ticket-data';
import type { TestTicketData, QrTicketData } from './render-ticket';

const logger = createLogger('printing');

const ORDER_COLUMNS =
  'order_number, customer_name, customer_phone, customer_id, order_type, status, payment_method, payment_status, refunded_amount, cancellation_reason, total, ' +
  'tax_amount, delivery_fee, discount_amount, tip_amount, delivery_address, delivery_instructions, driver_tracking_token, table_name, ' +
  'include_utensils, scheduled_for, estimated_ready_minutes, prepared_at, created_at, notes, unavailable_items';

const RESTAURANT_COLUMNS = 'name, slug, timezone, currency, locale, tax_label, custom_domain, domain_verified';

const ITEM_COLUMNS =
  'qty, line_total, notes, modifier_lines, products ( name ), product_variants ( name ), ' +
  'order_item_extras ( price, product_extras ( name ) ), order_item_modifiers ( option_name, price_delta )';

export async function loadTicketData(args: {
  orderId: string;
  restaurantId: string;
  kind: Exclude<TicketKind, 'test'>;
  reprintedAt?: Date;
}): Promise<TicketData | null> {
  const db = createAdminClient();
  const [orderRes, restaurantRes, itemsRes] = await Promise.all([
    db.from('orders').select(ORDER_COLUMNS).eq('id', args.orderId).eq('restaurant_id', args.restaurantId).maybeSingle(),
    db.from('restaurants').select(RESTAURANT_COLUMNS).eq('id', args.restaurantId).maybeSingle(),
    db.from('order_items').select(ITEM_COLUMNS).eq('order_id', args.orderId),
  ]);

  if (orderRes.error || restaurantRes.error || itemsRes.error) {
    logger.error('ticket load failed', {
      orderId: args.orderId,
      code: orderRes.error?.code ?? restaurantRes.error?.code ?? itemsRes.error?.code,
    });
    return null;
  }
  if (!orderRes.data || !restaurantRes.data) return null;
  const order = orderRes.data as unknown as TicketOrderRow;

  // "New customer" / "19th order" como Uber: los pedidos de este cliente hasta este,
  // sin cancelados. Si falla, el ticket sale igual, sin la línea.
  let customerOrders: number | undefined;
  if (order.customer_id && order.created_at) {
    const { count, error } = await db.from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', args.restaurantId)
      .eq('customer_id', order.customer_id)
      .lte('created_at', order.created_at)
      .neq('status', 'cancelled');
    if (error) logger.error('ticket customer count failed', { orderId: args.orderId, code: error.code });
    else if (count) customerOrders = count;
  }

  // Cuadro del motivo: las devoluciones de este pedido (si las hay). Si falla,
  // el ticket sale igual, con el motivo de cancelación del pedido.
  let refunds: TicketRefundRow[] | undefined;
  if (order.status === 'cancelled' || Number(order.refunded_amount ?? 0) > 0) {
    const { data, error } = await db.from('order_refunds')
      .select('kind, amount, reason, note, items, via, created_at')
      .eq('order_id', args.orderId)
      .eq('restaurant_id', args.restaurantId)
      .order('created_at', { ascending: true });
    if (error) logger.error('ticket refunds load failed', { orderId: args.orderId, code: error.code });
    else refunds = (data ?? []) as TicketRefundRow[];
  }

  return toTicketData({
    kind: args.kind,
    order,
    refunds,
    customerOrders,
    restaurant: restaurantRes.data as unknown as TicketRestaurantRow,
    items: (itemsRes.data ?? []) as unknown as TicketItemRow[],
    appUrl: process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app',
    reprintedAt: args.reprintedAt,
  });
}

/** Datos del ticket de prueba (F3): nombre, idioma y hora local del restaurante. */
export async function loadTestTicketData(restaurantId: string): Promise<TestTicketData | null> {
  const { data, error } = await createAdminClient()
    .from('restaurants').select('name, locale, timezone').eq('id', restaurantId).maybeSingle();
  if (error) logger.error('test ticket load failed', { restaurantId, code: error.code });
  if (!data) return null;
  const r = data as { name: string; locale: string | null; timezone: string | null };
  const locale = r.locale === 'en' ? 'en' : 'es';
  return {
    locale,
    restaurant: { name: r.name },
    placedAt: new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-MX', {
      timeZone: r.timezone || 'America/New_York', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date()),
  };
}

/**
 * Hoja con el QR de la tienda (kind 'qr'). El QR lleva a la misma URL que el QR
 * general del panel (Mesas): <app>/<slug>.
 */
export async function loadQrTicketData(restaurantId: string): Promise<QrTicketData | null> {
  const { data, error } = await createAdminClient()
    .from('restaurants').select('name, slug, locale').eq('id', restaurantId).maybeSingle();
  if (error) logger.error('qr ticket load failed', { restaurantId, code: error.code });
  if (!data) return null;
  const r = data as { name: string; slug: string | null; locale: string | null };
  if (!r.slug?.trim()) return null;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app').replace(/\/$/, '');
  const url = `${appUrl}/${r.slug.trim()}`;
  return {
    locale: r.locale === 'en' ? 'en' : 'es',
    restaurantName: r.name,
    url,
    displayUrl: url.replace(/^https?:\/\//, ''),
  };
}
