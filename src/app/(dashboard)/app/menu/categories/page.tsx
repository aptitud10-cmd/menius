import { getDashboardContext } from '@/lib/get-dashboard-context';
import { CategoriesManager } from '@/components/menu/CategoriesManager';
import { getServerDashboardLocale } from '@/lib/dashboard-locale-server';

export default async function CategoriesPage() {
  const { supabase, restaurantId } = await getDashboardContext();

  const [{ data: categories }, { data: restaurant }] = await Promise.all([
    supabase
      .from('categories')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('sort_order'),
    supabase
      .from('restaurants')
      .select('locale')
      .eq('id', restaurantId)
      .maybeSingle(),
  ]);
  const lang = await getServerDashboardLocale(restaurant?.locale);

  return (
    <div>
      <h1 className="dash-heading mb-6">{lang === 'en' ? 'Categories' : 'Categorías'}</h1>
      <CategoriesManager initialCategories={categories ?? []} />
    </div>
  );
}
