import Link from "next/link";
import CrispChat from "@/components/CrispChat";
import { getDashboardContext } from "@/lib/get-dashboard-context";
import { getEffectivePlanId } from "@/lib/auth/check-plan";
import type { Metadata } from "next";
import {
  getServerDashboardLocale,
  getMetadataDashboardLocale,
} from "@/lib/dashboard-locale-server";
import { DashboardNav } from "@/components/dashboard/DashboardNav";
import { DashboardLocaleProvider } from "@/hooks/use-dashboard-locale";
import { PriceRegionProvider } from "@/hooks/use-price-region";
import { regionForCountry } from "@/lib/pricing-regions";
import { AIChatWidget } from "@/components/dashboard/AIChatWidget";
import { Breadcrumbs } from "@/components/dashboard/Breadcrumbs";
import { CommandPalette } from "@/components/dashboard/CommandPalette";
import { OrderNotifier } from "@/components/dashboard/OrderNotifier";
import { SidebarSoundButton } from "@/components/dashboard/SidebarSoundButton";
import { IdentifyUser } from "@/components/dashboard/IdentifyUser";
import { TrialBanner } from "@/components/dashboard/TrialBanner";
import { LimitWarningBanner } from "@/components/dashboard/LimitWarningBanner";
import { LegalAcceptanceBanner } from "@/components/dashboard/LegalAcceptanceBanner";
import { hasAcceptedTerms } from "@/lib/legal/acceptances";
import { StripeConnectBanner } from "@/components/dashboard/StripeConnectBanner";
import { WelcomeQRModal } from "@/components/dashboard/WelcomeQRModal";
import { NotificationBell } from "@/components/dashboard/NotificationBell";
import { MobileBottomNav } from "@/components/dashboard/MobileBottomNav";
import { DashboardScrollFix } from "@/components/dashboard/DashboardScrollFix";
import { DashToastProvider } from "@/components/dashboard/DashToast";
import { RestaurantSwitcher } from "@/components/dashboard/RestaurantSwitcher";
import { PanelTabletBar } from "@/components/dashboard/PanelTabletBar";
import { redirect } from "next/navigation";

// Título de la pestaña en el idioma del panel (las páginas sin título propio
// lo heredan: "Panel | MENIUS" / "Dashboard | MENIUS").
// Sin traductor de Chrome en el panel: tiene su propio selector ES/EN, y el
// traductor cambia los textos por debajo de React y tumba la página
// (removeChild). Pasó en Ajustes el 2026-12-16 con el panel en inglés.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getMetadataDashboardLocale();
  return { title: locale === "en" ? "Dashboard" : "Panel", other: { google: "notranslate" } };
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, userId, userEmail, restaurantId, panelTablet } =
    await getDashboardContext();

  // getDashboardContext ya autenticó al usuario (una llamada a auth.getUser).
  // Reusamos su email en vez de un segundo getUser() de red aquí.
  const [
    { data: profile },
    { data: restaurant },
    { data: subscription },
    resolvedPlanId,
    termsAccepted,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("restaurants")
      .select("name, slug, locale, currency, country_code, stripe_onboarding_complete")
      .eq("id", restaurantId)
      .maybeSingle(),
    supabase
      .from("subscriptions")
      .select("plan_id, status, trial_end, stripe_subscription_id")
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    // El plan del menú lateral sale de la misma fuente que los gates del
    // backend (gracia de past_due, trial vigente): así el
    // dueño no ve candados que el servidor no aplica, ni al revés.
    // `subscription` se sigue leyendo aparte solo para TrialBanner.
    getEffectivePlanId(restaurantId),
    // En la tablet compartida no se pide: acepta el dueño, no el personal.
    panelTablet ? true : hasAcceptedTerms(restaurantId),
  ]);

  if (!restaurant) redirect("/onboarding/create-restaurant");

  const initials = (profile?.full_name || userEmail || "U")
    .split(" ")
    .map((w: string) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const defaultLocale = await getServerDashboardLocale(restaurant?.locale);

  return (
    <DashboardLocaleProvider defaultLocale={defaultLocale}>
      <PriceRegionProvider region={regionForCountry(restaurant.country_code)}>
      <DashToastProvider>
        <DashboardScrollFix />
        <div translate="no" className="min-h-dvh bg-gray-50 text-gray-900 flex overflow-x-hidden">
          {/* Sidebar */}
          <aside className="hidden md:flex flex-col w-[260px] bg-white border-r border-gray-200 sticky top-0 h-dvh">
            {/* Logo + restaurant */}
            <div className="px-5 pt-5 pb-4 border-b border-gray-100">
              <Link
                href="/app"
                className="flex items-center gap-2.5 min-w-0 mb-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold tracking-tight text-gray-900 truncate">
                    MENIUS
                  </p>
                  <p className="text-[11px] text-gray-400 truncate leading-tight">
                    {restaurant?.name ?? "Mi Restaurante"}
                  </p>
                </div>
              </Link>
              <RestaurantSwitcher
                currentRestaurantId={restaurantId}
                currentName={restaurant?.name ?? "Mi Restaurante"}
                isEn={defaultLocale === "en"}
              />
            </div>

            {/* Navigation */}
            <div className="flex-1 overflow-y-auto px-3 py-4 scrollbar-hide">
              <DashboardNav
                slug={restaurant?.slug ?? ""}
                planId={resolvedPlanId}
              />
            </div>

            <TrialBanner initialSub={subscription ?? null} />
            <LimitWarningBanner />

            {/* User profile + sound toggle + notification bell */}
            <div className="px-4 py-4 border-t border-gray-100 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-xs font-bold shrink-0">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-gray-800 truncate">
                    {profile?.full_name || (defaultLocale === "en" ? "No name" : "Sin nombre")}
                  </p>
                  <p className="text-[11px] text-gray-400 truncate">
                    {userEmail}
                  </p>
                </div>
                <NotificationBell restaurantId={restaurantId} />
              </div>
              <SidebarSoundButton />
            </div>
          </aside>

          {/* Main area */}
          <div className="flex-1 flex flex-col min-w-0 overscroll-y-contain">
            {/* Mobile header */}
            <header className="md:hidden bg-white border-b border-gray-200 px-4 h-14 flex items-center justify-between sticky top-0 z-30">
              <div className="flex items-center gap-2 min-w-0">
                <Link href="/app" className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-bold tracking-tight text-gray-900 shrink-0">
                    MENIUS
                  </span>
                </Link>
                <RestaurantSwitcher
                  currentRestaurantId={restaurantId}
                  currentName={restaurant?.name ?? "Mi Restaurante"}
                  isEn={defaultLocale === "en"}
                />
              </div>
              <div className="flex items-center gap-2">
                <NotificationBell restaurantId={restaurantId} />
                <SidebarSoundButton mobile />
                <DashboardNav
                  slug={restaurant?.slug ?? ""}
                  mobile
                  planId={resolvedPlanId}
                />
              </div>
            </header>

            <div className="md:hidden">
              <TrialBanner initialSub={subscription ?? null} />
              <LimitWarningBanner />
            </div>

            {!termsAccepted && (
              <LegalAcceptanceBanner
                key={restaurantId}
                restaurantName={restaurant.name}
              />
            )}

            <StripeConnectBanner
              stripeOnboardingComplete={
                restaurant?.stripe_onboarding_complete ?? false
              }
              isEn={defaultLocale === "en"}
            />

            <main
              id="main-content"
              className="flex-1 p-4 pb-24 md:p-6 lg:p-8 max-w-6xl w-full mx-auto overflow-x-hidden"
            >
              <Breadcrumbs />
              {children}
            </main>
          </div>

          <MobileBottomNav />
          <CommandPalette slug={restaurant?.slug ?? ""} />
          <AIChatWidget />
          <CrispChat
            userEmail={userEmail ?? undefined}
            userName={profile?.full_name ?? undefined}
            hideWidget
          />
          {panelTablet && <PanelTabletBar restaurantId={restaurantId} />}
          <OrderNotifier
            restaurantId={restaurantId}
            currency={restaurant?.currency || "USD"}
          />
          <WelcomeQRModal
            slug={restaurant?.slug ?? ""}
            restaurantName={restaurant?.name ?? "Mi Restaurante"}
            locale={defaultLocale}
          />
          <IdentifyUser
            userId={userId}
            email={userEmail ?? undefined}
            name={profile?.full_name ?? undefined}
            restaurantId={restaurantId}
            restaurantName={restaurant?.name ?? undefined}
          />
        </div>
      </DashToastProvider>
      </PriceRegionProvider>
    </DashboardLocaleProvider>
  );
}
