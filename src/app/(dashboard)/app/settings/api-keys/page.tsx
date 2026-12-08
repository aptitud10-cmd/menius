import { createClient } from '@/lib/supabase/server';
import { getDashboardContext } from '@/lib/get-dashboard-context';
import { checkPlanAccess } from '@/lib/plan-access';
import { PlanUpgradeWall } from '@/components/dashboard/PlanUpgradeWall';
import ApiKeysContent from './_content';
import { getServerDashboardLocale } from '@/lib/dashboard-locale-server';

export default async function ApiKeysPage() {
  const { restaurantId } = await getDashboardContext(false, true);
  const hasAccess = await checkPlanAccess('business');
  if (!hasAccess) {
    const supabase = await createClient();
    const { data: rest } = await supabase.from('restaurants').select('locale').eq('id', restaurantId).maybeSingle();
    // Idioma del panel (cookie del selector); si no hay, el de la tienda.
    const locale = await getServerDashboardLocale(rest?.locale);
    return <PlanUpgradeWall requiredPlan="business" locale={locale} featureEs="API Keys" featureEn="API Keys" />;
  }
  return <ApiKeysContent />;
}
