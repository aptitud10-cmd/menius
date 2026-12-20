import type { createAdminClient } from '@/lib/supabase/admin';
import type { CustomerLastOrder } from '@/lib/customer-last-order';

/**
 * "La última vez pidió…" (aviso de pedido nuevo del Counter): por cada pedido,
 * el pedido anterior ACEPTADO del mismo cliente en el mismo restaurante (fecha +
 * platos). Sin pendientes (un pago en línea abandonado o el otro pedido de la
 * cola) ni cancelados. Nunca teléfono, dirección ni montos.
 */
export async function queryCustomerLastOrders(
  db: ReturnType<typeof createAdminClient>, restaurantId: string, ids: string[],
): Promise<Record<string, CustomerLastOrder | null>> {
  const { data: cur, error } = await db
    .from('orders')
    .select('id, customer_id, created_at')
    .eq('restaurant_id', restaurantId)
    .in('id', ids);
  if (error) throw new Error(error.message);

  const out: Record<string, CustomerLastOrder | null> = {};
  await Promise.all((cur ?? []).map(async (o: { id: string; customer_id: string | null; created_at: string }) => {
    if (!o.customer_id) { out[o.id] = null; return; }
    const { data: prev } = await db
      .from('orders')
      .select('created_at, order_items(qty, product_name, product:products(name))')
      .eq('restaurant_id', restaurantId)
      .eq('customer_id', o.customer_id)
      .not('status', 'in', '(pending,cancelled)')
      .lt('created_at', o.created_at)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const rows = ((prev as { order_items?: unknown[] } | null)?.order_items ?? []) as {
      qty: number | null; product_name: string | null; product: { name: string | null } | { name: string | null }[] | null;
    }[];
    const items = rows.flatMap((r) => {
      const p = Array.isArray(r.product) ? r.product[0] : r.product;
      const name = (r.product_name || p?.name || '').trim();
      return name ? [{ name, qty: Number(r.qty) > 0 ? Number(r.qty) : 1 }] : [];
    });
    out[o.id] = prev && items.length ? { at: (prev as { created_at: string }).created_at, items } : null;
  }));
  return out;
}
