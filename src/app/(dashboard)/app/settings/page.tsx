import { redirect } from 'next/navigation';
import { getDashboardContext } from '@/lib/get-dashboard-context';
import { RestaurantSettings } from '@/components/dashboard/RestaurantSettings';
import { PrinterSettingsSection } from '@/components/dashboard/PrinterSettingsSection';
import { FiscalSettings } from '@/components/dashboard/FiscalSettings';
import { KDSStationsSettings } from '@/components/dashboard/KDSStationsSettings';
import { MercadoPagoSettings } from '@/components/dashboard/MercadoPagoSettings';
import { WidgetCode } from './WidgetCode';
import { getDashboardTranslations } from '@/lib/dashboard-translations';
import { onlinePaymentsAllowedByPlan } from '@/lib/payments/online-ready';
import { stripRestaurantSecrets } from '@/lib/restaurant-owner-fields';
import { getServerDashboardLocale } from '@/lib/dashboard-locale-server';
import { alertCallConfig, formatUsPhone } from '@/lib/notifications/alert-call';

export default async function SettingsPage() {
  const { supabase, restaurantId } = await getDashboardContext();

  const [{ data: restaurantRow }, { data: kdsStations }, subResult] = await Promise.all([
    supabase.from('restaurants').select('*').eq('id', restaurantId).maybeSingle(),
    supabase.from('kds_stations').select('*').eq('restaurant_id', restaurantId).order('position'),
    supabase
      .from('subscriptions')
      .select('status, trial_end, plan_id, past_due_since')
      .eq('restaurant_id', restaurantId)
      .maybeSingle(),
  ]);

  if (!restaurantRow) redirect('/onboarding/create-restaurant');
  // Lo que viaja a los componentes de cliente va sin llaves: antes el token de
  // Mercado Pago iba en texto plano dentro del payload de la página.
  const restaurant = stripRestaurantSecrets(restaurantRow);

  const isMxn = restaurant?.currency === 'MXN';
  // Textos del panel (títulos, impresoras, widget, Mercado Pago): idioma del panel, no el de la tienda.
  const locale = await getServerDashboardLocale(restaurant?.locale);
  // MercadoPago operates in LatAm only — not in US, CA, GB, EU, AU
  const MP_COUNTRIES = new Set(['MX','AR','CO','PE','CL','UY','BR','BO','DO','EC','GT','HN','NI','CR','PA','VE','PY']);
  const showMercadoPago = MP_COUNTRIES.has((restaurant?.country_code ?? '').toUpperCase());
  const t = getDashboardTranslations(locale);
  // Same plan rule /api/orders uses before accepting a card payment. A failed
  // read does not claim cards are off (the server fails open too).
  const onlinePaymentsAllowed = subResult.error
    ? true
    : onlinePaymentsAllowedByPlan(subResult.data);

  // Número desde el que sale la llamada de aviso (para guardarlo como contacto).
  // Sin Twilio configurado la sección no se muestra.
  const callCfg = alertCallConfig();
  const alertCallFrom = callCfg ? formatUsPhone(callCfg.from) : null;

  return (
    <div className="space-y-10 pb-10">
      <div>
        <h1 className="dash-heading mb-5">{t.settings_title}</h1>
        <RestaurantSettings initialData={restaurant} onlinePaymentsAllowed={onlinePaymentsAllowed} alertCallFrom={alertCallFrom} />
      </div>
      <div id="printer" className="scroll-mt-20">
        <PrinterSettingsSection locale={locale} />
      </div>
      <div id="kds-stations">
        <h2 className="dash-heading mb-4">{t.settings_kds}</h2>
        <KDSStationsSettings
          initialStations={kdsStations ?? []}
          restaurantId={restaurantId}
        />
      </div>
      <div id="install" className="scroll-mt-20 bg-white rounded-2xl border border-gray-200 p-5">
        <h2 className="dash-heading mb-2">{t.settings_installTitle}</h2>
        <p className="text-sm text-gray-500 mb-4">{t.settings_installDesc}</p>
        <ol className="space-y-2 text-sm text-gray-600">
          <li className="flex gap-2"><span className="font-semibold text-gray-900">1.</span>{t.settings_installStep1}</li>
          <li className="flex gap-2"><span className="font-semibold text-gray-900">2.</span>{t.settings_installStep2}</li>
          <li className="flex gap-2"><span className="font-semibold text-gray-900">3.</span>{t.settings_installStep3}</li>
        </ol>
      </div>

      <div id="widget" className="scroll-mt-20 bg-white rounded-2xl border border-gray-200 p-5">
        <h2 className="dash-heading mb-2">{t.settings_widgetTitle}</h2>
        <WidgetCode slug={restaurant.slug} isEn={locale === 'en'} />
      </div>

      {/* MercadoPago — only for LatAm countries where MP operates */}
      {showMercadoPago && (
        <div id="mercadopago">
          <MercadoPagoSettings
            restaurantId={restaurantId}
            mpEnabled={(restaurant as any).mp_enabled ?? false}
            hasMpToken={restaurant.has_mp_token}
            locale={locale}
          />
        </div>
      )}

      {isMxn && (
        <div>
          <h2 className="dash-heading mb-4">{t.settings_cfdiTitle}</h2>
          <FiscalSettings
            restaurantId={restaurantId}
            initialData={{
              fiscal_rfc: restaurant.fiscal_rfc,
              fiscal_razon_social: restaurant.fiscal_razon_social,
              fiscal_regimen_fiscal: restaurant.fiscal_regimen_fiscal,
              fiscal_lugar_expedicion: restaurant.fiscal_lugar_expedicion,
            }}
          />
        </div>
      )}
    </div>
  );
}
