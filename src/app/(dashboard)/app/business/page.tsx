import { getDashboardContext } from '@/lib/get-dashboard-context';
import { BusinessOverview } from '@/components/dashboard/BusinessOverview';
import { getStartOfDayUTC } from '@/lib/date-utils';
import { isReceivedOrder, isSale, saleAmount, SALE_FIELDS } from '@/lib/sales';
import { checkPlanAccess } from '@/lib/plan-access';
import { getServerDashboardLocale, getMetadataDashboardLocale } from '@/lib/dashboard-locale-server';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getMetadataDashboardLocale();
  return { title: locale === 'en' ? 'Business overview' : 'Resumen del negocio' };
}

export default async function BusinessPage() {
  const { supabase, userId, restaurantId } = await getDashboardContext();

  // Fetch all branches owned by this user
  const { data: branches } = await supabase
    .from('restaurants')
    .select('id, name, slug, is_active, currency, locale, logo_url, created_at, timezone')
    .eq('owner_user_id', userId)
    .order('created_at', { ascending: true });

  const branchList = branches ?? [];
  // Gate existente de sucursales (Business). Solo decide si se ofrece agregar una.
  const canAddBranches = await checkPlanAccess('business');

  // "Hoy" se corta con la timezone REAL de cada sucursal, no con la medianoche
  // UTC del runtime de Vercel (que desfasaría el corte varias horas). Cada
  // sucursal puede tener timezone distinta, por eso el corte es per-branch.
  const statsResults = await Promise.all(
    branchList.map(branch => {
      const todayISO = getStartOfDayUTC(branch.timezone ?? 'America/Mexico_City').toISOString();
      return supabase
        .from('orders')
        .select(`id, total, tip_amount, created_at, ${SALE_FIELDS}`)
        .eq('restaurant_id', branch.id)
        .gte('created_at', todayISO);
    })
  );

  const branchStats = branchList.map((branch, i) => {
    // Unpaid online checkouts never reached the kitchen: not counted at all.
    const orders = (statsResults[i].data ?? []).filter(isReceivedOrder);
    // Same sale rule as Home and Analytics (lib/sales.ts).
    const completed = orders.filter(isSale);
    // 'pending' es el estado inicial real ('new' no existe en la DB); incluirlo
    // para que las órdenes recién entradas cuenten como activas.
    const active = orders.filter(o => ['pending', 'confirmed', 'preparing'].includes(o.status ?? ''));
    // Without tips (saleAmount), same as Home.
    const revenue = completed.reduce((sum, o) => sum + saleAmount(o), 0);
    return {
      ...branch,
      todayOrders: orders.length,
      activeOrders: active.length,
      todayRevenue: revenue,
      currency: branch.currency ?? 'MXN',
    };
  });

  // Idioma del panel (cookie del selector); si no hay, el de la tienda activa.
  const locale = await getServerDashboardLocale(branches?.find(b => b.id === restaurantId)?.locale);

  return <BusinessOverview branches={branchStats} currentRestaurantId={restaurantId} locale={locale} canAddBranches={canAddBranches} />;
}
