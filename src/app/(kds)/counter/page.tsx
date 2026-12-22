import { getDashboardContext } from '@/lib/get-dashboard-context';
import { OPEN_ORDER_STATUSES, olderOpenOrdersFilter } from '@/lib/order-state';
import { CounterView } from '@/components/orders/CounterView';
import { loadCounterSettings } from '@/lib/counter-settings';
import { getDeviceSession, isDeviceSession } from '@/lib/auth/device-session';
import { createAdminClient } from '@/lib/supabase/admin';

export const metadata = {
  title: 'Counter — MENIUS',
};

export default async function CounterPage() {
  const { supabase, restaurantId } = await getDashboardContext(true);

  const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
  const [{ data: restaurant }, { data: orders }, { data: oldScheduled }, isDevice, counterSettings, { data: anyOrder, error: anyOrderErr }] = await Promise.all([
    supabase
      .from('restaurants')
      .select('name, currency, slug, locale, latitude, longitude, tax_label, tax_included, orders_paused_until, orders_paused_reason, busy_extra_minutes, busy_until, timezone, day_cutoff, operating_hours, special_hours')
      .eq('id', restaurantId)
      .maybeSingle(),
    supabase
      .from('orders')
      .select(`
        *,
        table:tables ( name ),
        order_items (
          id, qty, unit_price, line_total, notes, modifier_lines,
          product:products ( id, name, image_url, dietary_tags, prep_time_minutes, station_id, category:categories ( send_to_kitchen ) ),
          variant:product_variants ( name ),
          order_item_extras ( price, product_extras ( name ) ),
          order_item_modifiers ( group_name, option_name, price_delta )
        )
      `)
      .eq('restaurant_id', restaurantId)
      .gte('created_at', sixHoursAgo)
      .order('created_at', { ascending: false })
      .limit(150),
    // Programados pendientes creados hace más de 6 h: sin esto no aparecían.
    supabase
      .from('orders')
      .select(`
        *,
        table:tables ( name ),
        order_items (
          id, qty, unit_price, line_total, notes, modifier_lines,
          product:products ( id, name, image_url, dietary_tags, prep_time_minutes, station_id, category:categories ( send_to_kitchen ) ),
          variant:product_variants ( name ),
          order_item_extras ( price, product_extras ( name ) ),
          order_item_modifiers ( group_name, option_name, price_delta )
        )
      `)
      .eq('restaurant_id', restaurantId)
      .in('status', OPEN_ORDER_STATUSES)
      .lt('created_at', sixHoursAgo)
      .or(olderOpenOrdersFilter(sixHoursAgo))
      .order('created_at', { ascending: false })
      .limit(50),
    isDeviceSession(supabase),
    // Sonido / colores / volumen. Consulta aparte y tolerante: si falla, defaults (nunca rompe el Counter).
    loadCounterSettings(supabase, restaurantId),
    // ¿Recibió alguna vez un pedido? Si no, el Counter vacío invita a hacer uno de prueba (#17).
    supabase.from('orders').select('id').eq('restaurant_id', restaurantId).limit(1),
  ]);

  // Volvió al Counter con el panel del dueño abierto (PIN): se cierra ya, no a los 10 min.
  if (isDevice) {
    const device = await getDeviceSession(supabase);
    if (device.panelUnlocked && device.sessionId) {
      await createAdminClient()
        .from('device_sessions')
        .update({ panel_unlocked_until: null })
        .eq('session_id', device.sessionId);
    }
  }

  const mappedOrders = [...(orders ?? []), ...(oldScheduled ?? [])].map((o: any) => ({
    ...o,
    items: o.order_items ?? [],
  }));

  return (
    <CounterView
      initialOrders={mappedOrders}
      restaurantId={restaurantId}
      restaurantName={restaurant?.name ?? 'Mi Restaurante'}
      currency={restaurant?.currency ?? 'MXN'}
      locale={restaurant?.locale ?? 'es'}
      restaurantLat={restaurant?.latitude ?? null}
      restaurantLng={restaurant?.longitude ?? null}
      taxLabel={(restaurant as any)?.tax_label ?? undefined}
      taxIncluded={(restaurant as any)?.tax_included ?? false}
      restaurantSlug={restaurant?.slug ?? undefined}
      schedule={{ timezone: restaurant?.timezone ?? null, dayCutoff: restaurant?.day_cutoff ?? null, hours: restaurant?.operating_hours ?? null, special: restaurant?.special_hours ?? null }}
      isDevice={isDevice}
      ownerPanel
      initialPausedUntil={restaurant?.orders_paused_until ?? null}
      initialPausedReason={restaurant?.orders_paused_reason === 'missed_order' ? 'missed_order' : null}
        initialBusy={{ extra: Number(restaurant?.busy_extra_minutes) || 0, until: restaurant?.busy_until ?? null }}
      initialSettings={counterSettings}
      neverOrdered={!anyOrderErr && (anyOrder?.length ?? 0) === 0}
    />
  );
}
