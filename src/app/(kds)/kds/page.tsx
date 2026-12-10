import { getDashboardContext } from '@/lib/get-dashboard-context';
import { KDSView } from '@/components/orders/KDSView';
import { headers } from 'next/headers';
import { hasPlanAccess } from '@/lib/auth/check-plan';
import { isKitchenAppUserAgent } from '@/lib/safe-next';
import { PlanUpgradeWall } from '@/components/dashboard/PlanUpgradeWall';

export default async function KDSFullscreenPage() {
  // true: la tablet vinculada con código (app MENIUS Kitchen o la del Counter)
  // también abre la cocina. checkPlanAccess() no sirve aquí: llama al contexto
  // sin allowDevice y mandaría la tablet de vuelta.
  const { supabase, restaurantId } = await getDashboardContext(true);
  const inKitchenApp = isKitchenAppUserAgent((await headers()).get('user-agent'));

  const hasAccess = await hasPlanAccess(restaurantId, 'pro');
  if (!hasAccess) {
    const { data: rest } = await supabase.from('restaurants').select('locale').eq('id', restaurantId).maybeSingle();
    const locale = rest?.locale === 'en' ? 'en' : 'es';
    return <PlanUpgradeWall requiredPlan="pro" locale={locale} featureEs="Pantalla de Cocina (KDS)" featureEn="Kitchen Display (KDS)" />;
  }

  const [{ data: restaurant }, { data: orders }, { data: kdsStations }, { data: stationProducts }, { data: counterSettings }] = await Promise.all([
    supabase
      .from('restaurants')
      .select('name, currency, phone, address, slug, tax_label, tax_included, orders_paused_until, busy_extra_minutes, busy_until, locale, day_cutoff')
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
      .gte('created_at', new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString())
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('kds_stations').select('*').eq('restaurant_id', restaurantId).order('position'),
    supabase.from('products').select('station_id').eq('restaurant_id', restaurantId).not('station_id', 'is', null).limit(5000),
    // La cocina sigue la apariencia del Counter. Sin fila (nunca se guardaron los ajustes del Counter) → Oscuro.
    supabase.from('counter_settings').select('screen_theme').eq('restaurant_id', restaurantId).maybeSingle(),
  ]);

  // Only stations with at least one dish: picking an empty one left the
  // kitchen screen blank (a station created but never assigned).
  const stationDishCount: Record<string, number> = {};
  for (const p of (stationProducts ?? []) as { station_id: string }[]) stationDishCount[p.station_id] = (stationDishCount[p.station_id] ?? 0) + 1;
  const activeStations = (kdsStations ?? []).filter((s: { id: string }) => (stationDishCount[s.id] ?? 0) > 0);

  const mappedOrders = (orders ?? []).map((o: any) => ({
    ...o,
    items: o.order_items ?? [],
  }));

  return (
    <KDSView
      initialOrders={mappedOrders}
      restaurantId={restaurantId}
      restaurantName={restaurant?.name ?? 'Mi Restaurante'}
      currency={restaurant?.currency ?? 'MXN'}
      restaurantPhone={restaurant?.phone ?? undefined}
      restaurantAddress={restaurant?.address ?? undefined}
      restaurantSlug={restaurant?.slug ?? ''}
      taxLabel={(restaurant as any)?.tax_label ?? undefined}
      taxIncluded={(restaurant as any)?.tax_included ?? false}
      kdsStations={activeStations as { id: string; name: string; color: string; position: number }[]}
      initialPausedUntil={restaurant?.orders_paused_until ?? null}
      inKitchenApp={inKitchenApp}
      initialBusy={{ extra: Number(restaurant?.busy_extra_minutes) || 0, until: restaurant?.busy_until ?? null }}
      stationDishCount={stationDishCount}
      locale={restaurant?.locale === 'en' ? 'en' : 'es'}
      initialTheme={(counterSettings as { screen_theme?: string | null } | null)?.screen_theme ?? null}
      dayCutoff={(restaurant as { day_cutoff?: string | null } | null)?.day_cutoff ?? null}
    />
  );
}
