import { getServerDashboardLocale } from '@/lib/dashboard-locale-server';
import { getDashboardContext } from '@/lib/get-dashboard-context';
import { MarketingHub } from '@/components/dashboard/MarketingHub';
import { checkPlanAccess } from '@/lib/plan-access';
import { PlanUpgradeWall } from '@/components/dashboard/PlanUpgradeWall';

export default async function MarketingPage() {
  const { supabase, restaurantId } = await getDashboardContext();

  const hasAccess = await checkPlanAccess('pro');
  if (!hasAccess) {
    const { data: rest } = await supabase.from('restaurants').select('locale').eq('id', restaurantId).maybeSingle();
    const locale = await getServerDashboardLocale(rest?.locale);
    return <PlanUpgradeWall requiredPlan="pro" locale={locale} featureEs="Marketing y Campañas" featureEn="Marketing & Campaigns" />;
  }

  const [
    { data: restaurant },
    { count: totalCustomers },
    { count: customersWithEmail },
    { count: customersWithPhone },
    { count: customersOptedIn },
  ] = await Promise.all([
    supabase.from('restaurants').select('name, slug, currency, locale, notification_email, notifications_enabled').eq('id', restaurantId).maybeSingle(),
    supabase.from('customers').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId),
    supabase.from('customers').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId).not('email', 'is', null).neq('email', ''),
    supabase.from('customers').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId).not('phone', 'is', null).neq('phone', ''),
    // A quién le llega una campaña: aceptó ofertas al pedir y no se dio de baja.
    supabase.from('customers').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId).contains('tags', ['marketing_opt_in']).not('tags', 'cs', '{"unsubscribed"}'),
  ]);

  return (
    <MarketingHub
      restaurantName={restaurant?.name ?? ''}
      menuSlug={restaurant?.slug ?? ''}
      restaurantLocale={restaurant?.locale ?? 'es'}
      totalCustomers={totalCustomers ?? 0}
      customersWithEmail={customersWithEmail ?? 0}
      customersWithPhone={customersWithPhone ?? 0}
      customersOptedIn={customersOptedIn ?? 0}
      notificationsEnabled={restaurant?.notifications_enabled !== false}
      hasEmail={!!restaurant?.notification_email}
    />
  );
}
