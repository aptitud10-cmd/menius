import 'server-only';
import { cookies } from 'next/headers';
import type { DashboardLocale } from '@/lib/dashboard-translations';
import { DASHBOARD_LOCALE_COOKIE } from '@/lib/dashboard-locale-cookie';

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
