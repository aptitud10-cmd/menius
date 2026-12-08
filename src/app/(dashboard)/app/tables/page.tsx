import { getDashboardContext } from '@/lib/get-dashboard-context';
import { TablesManager } from '@/components/dashboard/TablesManager';
import { getServerDashboardLocale } from '@/lib/dashboard-locale-server';
import { usablePaymentMethods } from '@/lib/payments/online-ready';
import type { PaymentMethod } from '@/types';

export default async function TablesPage() {
  const { supabase, restaurantId } = await getDashboardContext();

  const [tablesRes, restaurantRes] = await Promise.all([
    supabase
      .from('tables')
      .select('*')
      .eq('restaurant_id', restaurantId)
      .order('created_at'),
    supabase
      .from('restaurants')
      .select('name, slug, locale, payment_methods_enabled, stripe_account_id, stripe_onboarding_complete, currency, wompi_connected')
      .eq('id', restaurantId)
      .maybeSingle(),
  ]);

  const lang = await getServerDashboardLocale(restaurantRes.data?.locale);
  // Mismo criterio que el checkout: "paga desde tu celular" solo si la tienda
  // cobra online de verdad (Stripe terminado, o Wompi en COP).
  const acceptsOnlinePayment = restaurantRes.data
    ? usablePaymentMethods({
        ...restaurantRes.data,
        payment_methods_enabled: restaurantRes.data.payment_methods_enabled as PaymentMethod[] | null,
      }).includes('online')
    : false;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://menius.app').replace(/\/$/, '');
  const slug = restaurantRes.data?.slug ?? '';
  const tables = tablesRes.data ?? [];

  // Repair any QR code URLs that use the old /r/ prefix, have double slashes,
  // or point to a different domain — always ensure the canonical format.
  const badTables = tables.filter((table) => {
    const expected = `${appUrl}/${slug}?table=`;
    return table.qr_code_value && !table.qr_code_value.startsWith(expected);
  });
  if (badTables.length > 0) {
    await Promise.all(
      badTables.map((table) => {
        const correctUrl = `${appUrl}/${slug}?table=${encodeURIComponent(table.name)}`;
        table.qr_code_value = correctUrl;
        return supabase.from('tables').update({ qr_code_value: correctUrl }).eq('id', table.id);
      }),
    );
  }

  return (
    <div>
      <h1 className="dash-heading mb-6">{lang === 'en' ? 'Tables & QR Codes' : 'Mesas y códigos QR'}</h1>
      <TablesManager
        initialTables={tables}
        restaurantSlug={slug}
        restaurantName={restaurantRes.data?.name ?? ''}
        acceptsOnlinePayment={acceptsOnlinePayment}
      />
    </div>
  );
}
