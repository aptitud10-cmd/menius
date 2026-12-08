import 'server-only';
import { cookies } from 'next/headers';
import type { DashboardLocale } from '@/lib/dashboard-translations';
import { DASHBOARD_LOCALE_COOKIE } from '@/lib/dashboard-locale-cookie';
import { getDashboardContext } from '@/lib/get-dashboard-context';

/**
 * Idioma del panel visto desde el servidor.
 * Manda la cookie que escribe el selector de idioma del panel; si no hay,
 * cae al idioma de la tienda (restaurants.locale).
 */
export async function getServerDashboardLocale(
  restaurantLocale?: string | null,
): Promise<DashboardLocale> {
  const fromCookie = (await cookies()).get(DASHBOARD_LOCALE_COOKIE)?.value;
  if (fromCookie === 'en' || fromCookie === 'es') return fromCookie;
  return restaurantLocale === 'en' ? 'en' : 'es';
}

/**
 * Idioma del panel para generateMetadata (título de la pestaña), donde todavía
 * no se tiene la tienda a mano. Con la cookie no consulta nada; sin cookie lee
 * el idioma de la tienda activa (getDashboardContext se comparte con el layout
 * por React.cache, así que no repite la autenticación).
 */
export async function getMetadataDashboardLocale(): Promise<DashboardLocale> {
  const fromCookie = (await cookies()).get(DASHBOARD_LOCALE_COOKIE)?.value;
  if (fromCookie === 'en' || fromCookie === 'es') return fromCookie;
  const { supabase, restaurantId } = await getDashboardContext();
  const { data } = await supabase
    .from('restaurants')
    .select('locale')
    .eq('id', restaurantId)
    .maybeSingle();
  return data?.locale === 'en' ? 'en' : 'es';
}
