import { createClient } from '@/lib/supabase/server';
import { getDashboardContext } from '@/lib/get-dashboard-context';
import { checkPlanAccess } from '@/lib/plan-access';
import { PlanUpgradeWall } from '@/components/dashboard/PlanUpgradeWall';
import { resolveTimezone } from '@/lib/date-utils';
import PromotionsContent from './_content';

export default async function PromotionsPage() {
  const { restaurantId } = await getDashboardContext();
  const hasAccess = await checkPlanAccess('pro');
  const supabase = await createClient();
  if (!hasAccess) {
    const { data: rest } = await supabase.from('restaurants').select('locale').eq('id', restaurantId).maybeSingle();
    const locale = rest?.locale === 'en' ? 'en' : 'es';
    return <PlanUpgradeWall requiredPlan="pro" locale={locale} featureEs="Promociones y Cupones" featureEn="Promotions & Coupons" />;
  }
  // Moneda y zona horaria del restaurante: montos y vencimientos se muestran
  // como los ve el dueño, no con "$" fijo ni con la hora del navegador.
  const { data: rest } = await supabase.from('restaurants').select('timezone, currency').eq('id', restaurantId).maybeSingle();
  return <PromotionsContent currency={rest?.currency ?? 'USD'} timezone={resolveTimezone(rest?.timezone)} />;
}
