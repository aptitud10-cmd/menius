import { redirect } from 'next/navigation';
import { getDashboardContext } from '@/lib/get-dashboard-context';
import { stripRestaurantSecrets } from '@/lib/restaurant-owner-fields';
import { DashboardHome } from '@/components/dashboard/DashboardHome';
import { resolveTimezone, localDateString, localDayStartUTC, addDaysToDateString } from '@/lib/date-utils';
import { isSale, isReceivedOrder, saleAmount, SALE_FIELDS, type SaleFields } from '@/lib/sales';
import { fetchAllRows } from '@/lib/supabase/fetch-all';
import { FREE_MONTHLY_ORDER_LIMIT } from '@/lib/plans';
import { getServerDashboardLocale } from '@/lib/dashboard-locale-server';

interface HomeOrderRow extends SaleFields {
  id: string;
  total: number | string | null;
  tip_amount: number | string | null;
  status: string;
  created_at: string;
  order_type: string | null;
}

interface HomeItemRow {
  id: string;
  qty: number;
  products: { name: string } | { name: string }[] | null;
  order: SaleFields | SaleFields[] | null;
}

const HOME_ORDER_COLUMNS = `id, total, tip_amount, created_at, order_type, ${SALE_FIELDS}`;

/** Returns the hour (0-23) for a given Date in the specified timezone. */
function getHourInTimezone(date: Date, timezone: string): number {
  const h = parseInt(
    new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hour12: false }).format(date),
    10,
  );
  return h === 24 ? 0 : h;
}

/** Returns a YYYY-MM-DD string for a Date in the specified timezone. */
function getDateStrInTimezone(date: Date, timezone: string): string {
  return date.toLocaleDateString('en-CA', { timeZone: timezone });
}

export default async function DashboardPage() {
  const { supabase, restaurantId } = await getDashboardContext();

  // Fetch restaurant first to get its timezone for correct date calculations
  const restaurantRes = await supabase
    .from('restaurants')
    .select('*')
    .eq('id', restaurantId)
    .maybeSingle();

  const restaurant = restaurantRes.data;
  if (!restaurant) redirect('/onboarding/create-restaurant');

  const timezone = resolveTimezone(restaurant.timezone as string | null);
  // Textos armados en el servidor (gráfico semanal, salud): idioma del panel, no el de la tienda.
  const panelLocale = await getServerDashboardLocale(restaurant.locale as string | null);

  // Compute today/weekAgo boundaries in the restaurant's local timezone
  const todayDate = localDateString(new Date(), timezone);
  const todayStart = localDayStartUTC(todayDate, timezone);
  const weekAgo = localDayStartUTC(addDaysToDateString(todayDate, -6), timezone);
  const yesterdayStart = localDayStartUTC(addDaysToDateString(todayDate, -1), timezone);

  // Paged reads: a single PostgREST response stops at 1000 rows.
  const ordersSince = (since: Date) =>
    fetchAllRows<HomeOrderRow>((from, to) =>
      supabase
        .from('orders')
        .select(HOME_ORDER_COLUMNS)
        .eq('restaurant_id', restaurantId)
        .gte('created_at', since.toISOString())
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );

  const atRiskThreshold = new Date(Date.now() - 21 * 24 * 3600 * 1000).toISOString();

  const [ordersRes, productsRes, tablesRes, recentOrdersRes, subRes, totalOrdersRes, weekOrdersRes, topProductsRes, lowStockRes, productsWithPhotoRes, activePromosRes, atRiskRes] = await Promise.all([
    ordersSince(todayStart),
    supabase
      .from('products')
      .select('id')
      .eq('restaurant_id', restaurantId)
      .eq('is_active', true),
    supabase
      .from('tables')
      .select('id')
      .eq('restaurant_id', restaurantId)
      .eq('is_active', true),
    supabase
      .from('orders')
      .select('id, restaurant_id, table_id, order_number, status, customer_name, customer_phone, notes, total, created_at')
      .eq('restaurant_id', restaurantId)
      // Sin pagos online pendientes de cobro (isAwaitingOnlinePayment): no existen para el restaurante.
      .or('status.neq.pending,payment_method.is.null,payment_method.not.in.(online,wallet),payment_status.eq.paid')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('subscriptions')
      .select('status, plan_id, trial_end, stripe_subscription_id')
      .eq('restaurant_id', restaurantId)
      .maybeSingle(),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', restaurantId),
    ordersSince(weekAgo),
    fetchAllRows<HomeItemRow>((from, to) =>
      supabase
        .from('order_items')
        .select('id, qty, products!inner(name, restaurant_id), order:orders!inner(restaurant_id, created_at, status, payment_method, payment_status)')
        .eq('order.restaurant_id', restaurantId)
        .neq('order.status', 'cancelled')
        .gte('order.created_at', weekAgo.toISOString())
        .order('id', { ascending: true })
        .range(from, to),
    ),
    supabase
      .from('products')
      .select('id, name, stock_qty, low_stock_threshold')
      .eq('restaurant_id', restaurantId)
      .eq('track_inventory', true)
      .eq('in_stock', true)
      .not('stock_qty', 'is', null)
      .lte('stock_qty', 10)
      .order('stock_qty', { ascending: true })
      .limit(10),
    // Health score queries — run in parallel with the main batch
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', restaurantId)
      .eq('is_active', true)
      .not('image_url', 'is', null)
      .neq('image_url', ''),
    supabase
      .from('promotions')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', restaurantId)
      .eq('is_active', true),
    supabase
      .from('customers')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', restaurantId)
      .lt('last_order_at', atRiskThreshold)
      .gte('total_orders', 2),
  ]);

  // Unpaid online checkouts never reached the restaurant: not orders, not cancellations.
  const todaysOrders = ordersRes.rows.filter(isReceivedOrder);
  // Sales use the shared rule in lib/sales.ts (same as Analytics, report and Orders).
  const revenueToday = todaysOrders.filter(isSale);
  // Without tips (saleAmount): the tip is the driver's or the team's.
  const salesToday = revenueToday.reduce((sum, o) => sum + saleAmount(o), 0);
  const pendingOrders = todaysOrders.filter((o) => o.status === 'pending').length;
  const cancelledToday = todaysOrders.filter((o) => o.status === 'cancelled').length;
  const avgOrderToday = revenueToday.length > 0 ? salesToday / revenueToday.length : 0;

  const activeProducts = productsRes.data?.length ?? 0;
  const activeTables = tablesRes.data?.length ?? 0;

  // Yesterday comparison — boundaries computed in restaurant timezone.
  // Same rules as today on each side: "Pedidos" = every order received (pending
  // and cancelled included, like ordersToday); "Ventas" = only sales (isSale).
  const weekOrders = weekOrdersRes.rows.filter(isReceivedOrder);
  const yesterdayOrders = weekOrders.filter((o) => {
    const d = new Date(o.created_at);
    return d >= yesterdayStart && d < todayStart;
  });
  const salesYesterday = yesterdayOrders.filter(isSale).reduce((s, o) => s + saleAmount(o), 0);

  // Revenue by order type (today) — solo órdenes cobradas
  const revenueByType = { dine_in: 0, pickup: 0, delivery: 0 };
  for (const o of revenueToday) {
    const t = (o.order_type || 'dine_in') as keyof typeof revenueByType;
    if (t in revenueByType) revenueByType[t] += saleAmount(o);
  }

  const stats = {
    ordersToday: todaysOrders.length,
    salesToday,
    activeProducts,
    activeTables,
    pendingOrders,
    cancelledToday,
    avgOrderToday,
    salesYesterday,
    ordersYesterday: yesterdayOrders.length,
    revenueByType,
  };

  // Build 7-day chart data — dates computed in restaurant's local timezone
  const weekOrdersAll = weekOrders;
  const dailyMap = new Map<string, { orders: number; revenue: number }>();
  for (let i = 6; i >= 0; i--) {
    // Calendar arithmetic on local dates (adding 24 h breaks on DST-change days)
    dailyMap.set(addDaysToDateString(todayDate, -i), { orders: 0, revenue: 0 });
  }
  for (const o of weekOrdersAll) {
    if (o.status === 'cancelled') continue;
    // Group each order into the restaurant's local calendar day
    const key = getDateStrInTimezone(new Date(o.created_at), timezone);
    const entry = dailyMap.get(key);
    if (entry) {
      // orders = actividad del día (todo lo non-cancelled);
      // revenue = solo órdenes cobradas, consistente con "Ventas hoy".
      entry.orders += 1;
      if (isSale(o)) entry.revenue += saleAmount(o);
    }
  }
  const chartLocale = panelLocale === 'en' ? 'en-US' : 'es';
  const chartData = Array.from(dailyMap.entries()).map(([date, data]) => ({
    date,
    // `date` is already the restaurant's local calendar day: format it in UTC so
    // zones far from UTC (±12 h) don't shift the label to the neighbouring day.
    label: new Date(date + 'T12:00:00Z').toLocaleDateString(chartLocale, { timeZone: 'UTC', weekday: 'short', day: 'numeric' }),
    ...data,
  }));

  // Hourly distribution (today) — hours in restaurant's local timezone
  const hourlyMap = new Map<number, number>();
  for (let h = 0; h < 24; h++) hourlyMap.set(h, 0);
  for (const o of todaysOrders) {
    if (o.status === 'cancelled') continue;
    const h = getHourInTimezone(new Date(o.created_at), timezone);
    hourlyMap.set(h, (hourlyMap.get(h) ?? 0) + 1);
  }
  const hourlyData = Array.from(hourlyMap.entries()).map(([hour, count]) => ({ hour: `${hour}:00`, count }));

  // Top products
  const productCounts = new Map<string, number>();
  for (const item of topProductsRes.rows) {
    const ord = Array.isArray(item.order) ? item.order[0] : item.order;
    if (!ord || !isSale(ord)) continue;
    const prod = Array.isArray(item.products) ? item.products[0] : item.products;
    const name = prod?.name;
    if (name) productCounts.set(name, (productCounts.get(name) ?? 0) + item.qty);
  }
  const topProducts = Array.from(productCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, qty]) => ({ name, qty }));

  // Order type breakdown
  const orderTypeCounts = { dine_in: 0, pickup: 0, delivery: 0 };
  for (const o of weekOrders) {
    if (o.status === 'cancelled') continue;
    const t = (o.order_type || 'dine_in') as keyof typeof orderTypeCounts;
    if (t in orderTypeCounts) orderTypeCounts[t]++;
  }

  const analytics = { chartData, hourlyData, topProducts, orderTypeCounts };

  // Determine free tier status
  let freeTier: { ordersThisMonth: number; monthlyLimit: number } | null = null;
  const sub = subRes.data;
  const now = new Date();
  const isFreePlan = (() => {
    if (!sub) return true;                                          // no subscription → free
    if (sub.status === 'active' || sub.status === 'past_due') return false;
    if (sub.status === 'trialing' && sub.trial_end && new Date(sub.trial_end) > now) return false;
    if (sub.plan_id === 'free' || sub.status === 'free') return true;
    if (sub.status === 'canceled' || sub.status === 'cancelled') return true;
    return true;                                                    // any other unknown status → free
  })();
  if (isFreePlan) {
    // Count orders this calendar month (month of the restaurant's timezone, not the server's)
    const monthStart = localDayStartUTC(`${todayDate.slice(0, 8)}01`, timezone);
    const { count: monthCount } = await supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', restaurantId)
      .neq('status', 'cancelled')
      .gte('created_at', monthStart.toISOString());
    freeTier = { ordersThisMonth: monthCount ?? 0, monthlyLimit: FREE_MONTHLY_ORDER_LIMIT };
  }

  const hasOpenDay = (() => {
    const hours = restaurant.operating_hours;
    if (!hours || typeof hours !== 'object') return false;
    return Object.values(hours).some((day: any) => day && !day.closed && day.open && day.close);
  })();

  const onboarding = {
    hasLogo: !!restaurant.logo_url,
    hasProfile: !!(restaurant.description && restaurant.phone),
    hasHours: hasOpenDay,
    hasProducts: activeProducts >= 5,
    hasTables: activeTables >= 1,
    hasOrders: (totalOrdersRes.count ?? 0) > 0,
  };

  // --- Health Score (1-100) ---
  // Each check has a weight; we sum passed weights / total weights * 100
  const weekOrderCount = weekOrders.filter(o => o.status !== 'cancelled').length;

  const productsWithPhoto = productsWithPhotoRes.count ?? 0;
  const activePromos = activePromosRes.count ?? 0;
  const atRiskCustomers = atRiskRes.count ?? 0;
  const photoRatio = activeProducts > 0 ? productsWithPhoto / activeProducts : 0;

  const en = panelLocale === 'en';
  const healthChecks: { label: string; ok: boolean; weight: number }[] = [
    {
      label: en ? 'Restaurant has a logo' : 'Restaurante tiene logo',
      ok: !!restaurant.logo_url,
      weight: 15,
    },
    {
      label: en ? 'Profile info complete (description + phone)' : 'Perfil completo (descripción + teléfono)',
      ok: !!(restaurant.description && restaurant.phone),
      weight: 15,
    },
    {
      label: en ? 'Operating hours configured' : 'Horario de atención configurado',
      ok: hasOpenDay,
      weight: 10,
    },
    {
      label: en ? 'At least 70% of products have photos' : 'Al menos 70% de productos tienen foto',
      ok: photoRatio >= 0.7,
      weight: 20,
    },
    {
      label: en ? 'Orders received this week' : 'Pedidos recibidos esta semana',
      ok: weekOrderCount > 0,
      weight: 20,
    },
    {
      label: en ? 'Has an active promotion' : 'Tiene una promoción activa',
      ok: activePromos > 0,
      weight: 10,
    },
    {
      label: en ? 'No at-risk customers (21+ days inactive)' : 'Sin clientes en riesgo (21+ días inactivos)',
      ok: atRiskCustomers === 0,
      weight: 10,
    },
  ];
  const totalWeight = healthChecks.reduce((s, c) => s + c.weight, 0);
  const passedWeight = healthChecks.filter(c => c.ok).reduce((s, c) => s + c.weight, 0);
  const healthScore = {
    score: Math.round((passedWeight / totalWeight) * 100),
    checks: healthChecks.map(({ label, ok }) => ({ label, ok })),
  };

  return (
    <DashboardHome
      restaurant={stripRestaurantSecrets(restaurant)}
      stats={stats}
      recentOrders={recentOrdersRes.data ?? []}
      lowStockProducts={lowStockRes.data ?? []}
      subscription={subRes.data ?? null}
      onboarding={onboarding}
      analytics={analytics}
      freeTier={freeTier}
      planId={sub?.plan_id ?? 'free'}
      healthScore={healthScore}
    />
  );
}
