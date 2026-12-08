import { createClient } from '@/lib/supabase/server';
import { getDashboardContext } from '@/lib/get-dashboard-context';
import { checkPlanAccess } from '@/lib/plan-access';
import { PlanUpgradeWall } from '@/components/dashboard/PlanUpgradeWall';
import StaffContent from './_content';
import { getServerDashboardLocale } from '@/lib/dashboard-locale-server';

export default async function StaffPage() {
  // ownerOnly: una tablet con el panel abierto por PIN no gestiona repartidores
  // desde aquí (lo hace desde el Counter, con su propia hoja de repartidores).
  const { restaurantId } = await getDashboardContext(false, true);
  const hasAccess = await checkPlanAccess('starter');
  if (!hasAccess) {
    const supabase = await createClient();
    const { data: rest } = await supabase.from('restaurants').select('locale').eq('id', restaurantId).maybeSingle();
    // Idioma del panel (cookie del selector); si no hay, el de la tienda.
    const locale = await getServerDashboardLocale(rest?.locale);
    return <PlanUpgradeWall requiredPlan="starter" locale={locale} featureEs="Gestión de Equipo" featureEn="Team Management" />;
  }
  return <StaffContent />;
}
