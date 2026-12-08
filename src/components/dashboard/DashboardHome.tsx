'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ClipboardList, ShoppingBag, QrCode, TrendingUp, ExternalLink,
  ArrowRight, Sparkles, AlertTriangle, CreditCard, Clock,
  Copy, Check, Share2, BarChart3, PieChart, Flame,
  ArrowUpRight, ArrowDownRight, XCircle, DollarSign, Target,
  Heart, ChevronRight,
} from 'lucide-react';
import { formatPrice, timeAgo, getOrderStatusConfig, cn } from '@/lib/utils';

// Status pills for "Recent orders" on a white card. ORDER_STATUS_CONFIG colors are
// made for the dark Orders board (300 tones, translucent backgrounds) and are
// unreadable here.
const RECENT_STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700',
  confirmed: 'bg-blue-50 text-blue-700',
  preparing: 'bg-violet-50 text-violet-700',
  almost_ready: 'bg-violet-50 text-violet-700',
  ready: 'bg-emerald-50 text-emerald-700',
  out_for_delivery: 'bg-sky-50 text-sky-700',
  served: 'bg-teal-50 text-teal-700',
  delivered: 'bg-gray-100 text-gray-600',
  completed: 'bg-gray-100 text-gray-600',
  cancelled: 'bg-red-50 text-red-700',
};
import { getDashboardTranslations } from '@/lib/dashboard-translations';
import { OnboardingChecklist } from './OnboardingChecklist';
import { ActivationBanner } from './ActivationBanner';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import type { Order, Restaurant } from '@/types';

interface AnalyticsData {
  chartData: { date: string; label: string; orders: number; revenue: number }[];
  hourlyData: { hour: string; count: number }[];
  topProducts: { name: string; qty: number }[];
  orderTypeCounts: { dine_in: number; pickup: number; delivery: number };
}

interface DashboardHomeProps {
  restaurant: Restaurant;
  lowStockProducts?: { id: string; name: string; stock_qty: number; low_stock_threshold: number }[];
  stats: {
    ordersToday: number;
    salesToday: number;
    activeProducts: number;
    activeTables: number;
    pendingOrders: number;
    cancelledToday: number;
    avgOrderToday: number;
    salesYesterday: number;
    ordersYesterday: number;
    revenueByType: { dine_in: number; pickup: number; delivery: number };
  };
  recentOrders: Order[];
  subscription?: {
    status: string;
    plan_id: string;
    trial_end?: string | null;
    stripe_subscription_id?: string | null;
  } | null;
  onboarding?: {
    hasLogo: boolean;
    hasProfile: boolean;
    hasHours: boolean;
    hasProducts: boolean;
    hasTables: boolean;
    hasOrders: boolean;
  };
  analytics?: AnalyticsData;
  freeTier?: { ordersThisMonth: number; monthlyLimit: number } | null;
  planId?: string;
  healthScore?: {
    score: number;
    checks: { label: string; ok: boolean }[];
  } | null;
}

export function DashboardHome({ restaurant, lowStockProducts, stats, recentOrders, subscription, onboarding, analytics, freeTier, planId, healthScore }: DashboardHomeProps) {
  const { t, locale } = useDashboardLocale();
  const isEn = locale === 'en';
  const salesDelta = stats.salesYesterday > 0
    ? ((stats.salesToday - stats.salesYesterday) / stats.salesYesterday) * 100
    : stats.salesToday > 0 ? 100 : 0;
  const ordersDelta = stats.ordersYesterday > 0
    ? ((stats.ordersToday - stats.ordersYesterday) / stats.ordersYesterday) * 100
    : stats.ordersToday > 0 ? 100 : 0;
  const cancelRate = stats.ordersToday > 0 ? (stats.cancelledToday / stats.ordersToday) * 100 : 0;
  const orderStatusConfig = getOrderStatusConfig(isEn ? 'en' : 'es');

  // Quien se suscribió durante la prueba (Stripe cobra al terminar) no ve el aviso de "suscríbete".
  const isTrialing = subscription?.status === 'trialing' && !subscription.stripe_subscription_id;
  const trialDaysLeft = subscription?.trial_end
    ? Math.max(0, Math.ceil((new Date(subscription.trial_end).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : null;

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="dash-heading">{restaurant.name}</h1>
          <p className="text-sm text-gray-500 mt-1">{t.home_subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <ShareMenuButton slug={restaurant.slug} name={restaurant.name} storeLocale={restaurant.locale} />
          <Link
            href={`/${restaurant.slug}`}
            target="_blank"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 text-emerald-600 text-sm font-medium hover:bg-emerald-50 transition-colors border border-emerald-200"
          >
            <ExternalLink className="w-4 h-4" />
            {t.home_viewMenu}
          </Link>
        </div>
      </div>

      {/* Trial Banner */}
      {isTrialing && trialDaysLeft !== null && (
        <div className={cn(
          'rounded-2xl p-4 flex items-center justify-between gap-4 border',
          trialDaysLeft <= 3
            ? 'bg-red-500/6 border-red-500/15'
            : 'bg-emerald-50 border-emerald-200'
        )}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
              trialDaysLeft <= 3 ? 'bg-red-500/15' : 'bg-emerald-50'
            )}>
              {trialDaysLeft <= 3
                ? <AlertTriangle className="w-5 h-5 text-red-400" />
                : <Sparkles className="w-5 h-5 text-emerald-600" />
              }
            </div>
            <div className="min-w-0">
              <p className={cn('font-semibold text-sm', trialDaysLeft <= 3 ? 'text-red-700' : 'text-emerald-700')}>
                {trialDaysLeft <= 3
                  ? `${t.home_trialEndsIn} ${trialDaysLeft} ${trialDaysLeft !== 1 ? t.home_trialDays : t.home_trialDay}!`
                  : `${trialDaysLeft} ${t.home_trialDaysLeft}`
                }
              </p>
              <p className={cn('text-xs', trialDaysLeft <= 3 ? 'text-red-500/80' : 'text-emerald-600/80')}>
                {trialDaysLeft <= 3
                  ? t.home_trialChoosePlan
                  : t.home_trialEnjoy
                }
              </p>
              {trialDaysLeft > 3 && (
                <p className="text-xs text-emerald-500/70 mt-0.5">{t.home_trialDowngradeNote}</p>
              )}
            </div>
          </div>
          <Link
            href="/app/billing"
            className={cn(
              'flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold transition-colors shrink-0',
              trialDaysLeft <= 3
                ? 'bg-red-500 text-white hover:bg-red-600'
                : 'bg-emerald-500 text-white hover:bg-emerald-600'
            )}
          >
            <CreditCard className="w-4 h-4" />
            {t.home_viewPlans}
          </Link>
        </div>
      )}

      {/* Free plan banner */}
      {freeTier && (() => {
        const { ordersThisMonth, monthlyLimit } = freeTier;
        // Free no tiene tope de pedidos (FREE_MONTHLY_ORDER_LIMIT = -1): sin contador ni "menú pausado".
        const isUnlimited = monthlyLimit < 0;
        const remaining = monthlyLimit - ordersThisMonth;
        const isLimit = !isUnlimited && remaining <= 0;
        const isWarning = !isUnlimited && !isLimit && remaining <= 10;
        return (
          <div className={cn(
            'rounded-2xl p-4 flex items-center justify-between gap-4 border',
            isLimit ? 'bg-red-500/6 border-red-500/15'
              : isWarning ? 'bg-amber-50 border-amber-200'
              : 'bg-violet-50 border-violet-200'
          )}>
            <div className="flex items-center gap-3 min-w-0">
              <div className={cn(
                'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                isLimit ? 'bg-red-500/15' : isWarning ? 'bg-amber-100' : 'bg-violet-100'
              )}>
                {isLimit
                  ? <AlertTriangle className="w-5 h-5 text-red-400" />
                  : <Sparkles className="w-5 h-5 text-violet-500" />
                }
              </div>
              <div className="min-w-0">
                <p className={cn('font-semibold text-sm', isLimit ? 'text-red-700' : isWarning ? 'text-amber-700' : 'text-violet-700')}>
                  {isLimit
                    ? (isEn ? 'Monthly order limit reached — your menu is paused' : 'Límite mensual alcanzado — tu menú está pausado')
                    : isUnlimited
                      ? t.free_planBanner
                    : isEn
                      ? `Free plan · ${ordersThisMonth} / ${monthlyLimit} orders this month`
                      : `Plan gratuito · ${ordersThisMonth} / ${monthlyLimit} pedidos este mes`
                  }
                </p>
                <p className={cn('text-xs mt-0.5', isLimit ? 'text-red-500/80' : 'text-gray-500')}>
                  {isLimit
                    ? (isEn ? 'Upgrade to receive unlimited orders.' : 'Mejora tu plan para recibir pedidos ilimitados.')
                    : isUnlimited
                      ? t.home_freeOnlinePaymentsPro
                    : isEn
                      ? `${remaining} orders remaining · Upgrade for unlimited orders & delivery`
                      : `${remaining} pedidos restantes · Mejora para pedidos ilimitados y delivery`
                  }
                </p>
              </div>
            </div>
            <Link
              href="/app/billing"
              className={cn(
                'flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold transition-colors shrink-0',
                isLimit ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-violet-600 text-white hover:bg-violet-700'
              )}
            >
              <CreditCard className="w-4 h-4" />
              {isEn ? 'Upgrade' : 'Mejorar'}
            </Link>
          </div>
        );
      })()}

      {/* Upsell banner — free plan with real activity (has sales or orders this week) */}
      {planId === 'free' && (stats.salesToday > 0 || stats.ordersToday > 0) && (
        <div className="rounded-2xl p-4 flex items-center justify-between gap-4 border bg-linear-to-r from-violet-50 to-indigo-50 border-violet-200">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-violet-600" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm text-violet-800">{t.home_upsellTitle}</p>
              <p className="text-xs text-violet-600/80 mt-0.5">{t.home_upsellDesc}</p>
            </div>
          </div>
          <Link
            href="/app/billing"
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-bold hover:bg-violet-700 transition-colors shrink-0"
          >
            <CreditCard className="w-4 h-4" />
            {t.home_upsellCta}
          </Link>
        </div>
      )}

      {/* Activation banner — shown until first real order */}
      {onboarding && !onboarding.hasOrders && (
        <ActivationBanner
          slug={restaurant.slug}
          restaurantName={restaurant.name}
          locale={locale as 'es' | 'en'}
        />
      )}

      {/* Onboarding Checklist */}
      {onboarding && (
        <OnboardingChecklist restaurantSlug={restaurant.slug} steps={onboarding} />
      )}

      {/* Revenue Goal */}
      <RevenueGoal salesToday={stats.salesToday} currency={restaurant.currency} restaurantId={restaurant.id} />

      {/* Health Score */}
      {healthScore && <HealthScoreWidget score={healthScore.score} checks={healthScore.checks} />}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          label={t.home_salesToday}
          value={formatPrice(stats.salesToday, restaurant.currency, locale)}
          icon={TrendingUp}
          color="text-emerald-500"
          bg="bg-emerald-500/10"
          delta={salesDelta}
          deltaLabel={t.home_vsYesterday}
        />
        <KPICard
          label={t.home_ordersToday}
          value={stats.ordersToday.toString()}
          icon={ClipboardList}
          color="text-blue-500"
          bg="bg-blue-500/10"
          delta={ordersDelta}
          deltaLabel={t.home_vsYesterday}
        />
        <KPICard
          label={t.home_avgTicket}
          value={formatPrice(stats.avgOrderToday, restaurant.currency, locale)}
          icon={DollarSign}
          color="text-indigo-500"
          bg="bg-indigo-500/10"
        />
        <KPICard
          label={t.home_cancellations}
          value={`${stats.cancelledToday}`}
          icon={XCircle}
          color="text-red-400"
          bg="bg-red-500/10"
          extra={cancelRate > 0 ? `${cancelRate.toFixed(0)}% ${t.home_rate}` : undefined}
        />
      </div>

      {/* Analytics */}
      {analytics && <AnalyticsSection analytics={analytics} currency={restaurant.currency} />}

      {/* Pending alert */}
      {stats.pendingOrders > 0 && (
        <Link
          href="/app/orders"
          className="flex items-center justify-between p-4 rounded-2xl bg-amber-500/6 border border-amber-500/15 hover:bg-amber-500/10 transition-colors group"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="font-semibold text-sm text-amber-700">
                {stats.pendingOrders} {stats.pendingOrders === 1 ? t.home_pendingOrder : t.home_pendingOrders}
              </p>
              <p className="text-xs text-amber-600/70">{t.home_clickToManage}</p>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-amber-600/50 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      )}

      {/* Low stock alert */}
      {(lowStockProducts ?? []).length > 0 && (
        <div className="rounded-2xl bg-orange-500/6 border border-orange-500/15 p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-orange-600" />
            </div>
            <div>
              <p className="font-semibold text-sm text-orange-700">
                {lowStockProducts!.length} {lowStockProducts!.length !== 1 ? t.home_lowStockProducts : t.home_lowStockSingular}
              </p>
              <p className="text-xs text-orange-600/70">{t.home_checkInventory}</p>
            </div>
          </div>
          <div className="space-y-1.5">
            {lowStockProducts!.slice(0, 5).map(p => (
              <div key={p.id} className="flex items-center justify-between text-sm">
                <span className="text-gray-700 truncate">{p.name}</span>
                <span className={cn('font-bold tabular-nums', p.stock_qty <= 0 ? 'text-red-600' : 'text-orange-600')}>
                  {p.stock_qty <= 0 ? t.home_outOfStock : `${p.stock_qty} ${t.home_units}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent orders */}
      <div className="dash-card">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-[15px] text-gray-900">{t.home_recentOrders}</h2>
          <Link href="/app/orders" className="text-xs text-emerald-600 font-medium hover:text-emerald-700 flex items-center gap-1 transition-colors">
            {t.home_viewAll} <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
        {recentOrders.length === 0 ? (
          <div className="dash-empty py-10">
            <ClipboardList className="dash-empty-icon w-8 h-8" />
            <p className="dash-empty-title text-sm">{t.home_noOrdersYet}</p>
            <p className="dash-empty-desc text-xs">{t.home_noOrdersDesc}</p>
            <Link
              href="/app/tables"
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 transition-colors"
            >
              <QrCode className="w-3.5 h-3.5" />
              {t.nav_tables ?? 'Ver QR de mesas'}
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {recentOrders.map((order) => {
              const statusCfg = orderStatusConfig[order.status];
              return (
                <div key={order.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-gray-50/60 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div>
                      <p className="text-sm font-medium text-gray-700 truncate">{order.customer_name || t.home_noName}</p>
                      <p className="text-xs text-gray-500">{order.order_number} · {timeAgo(order.created_at, locale)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-medium', RECENT_STATUS_STYLE[order.status] ?? 'bg-gray-100 text-gray-600')}>
                      {statusCfg?.label ?? order.status}
                    </span>
                    <span className="font-semibold text-sm text-gray-900">{formatPrice(Number(order.total), restaurant.currency, locale)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <QuickLink href="/app/orders" label={t.home_manageOrders} icon={ClipboardList} />
        <QuickLink href="/app/menu/products" label={t.home_editMenu} icon={ShoppingBag} />
        <QuickLink href="/app/tables" label={t.home_tablesQR} icon={QrCode} />
      </div>

      {/* Getting started CTA for new restaurants */}
      {stats.activeProducts === 0 && (
        <EmptyRestaurantCTA restaurantSlug={restaurant.slug} />
      )}
    </div>
  );
}

function KPICard({
  label, value, icon: Icon, color, bg, delta, deltaLabel, extra,
}: {
  label: string; value: string; icon: any; color: string; bg: string;
  delta?: number; deltaLabel?: string; extra?: string;
}) {
  const isUp = delta !== undefined && delta >= 0;
  return (
    <div className="dash-card p-5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-[13px] font-medium text-gray-500">{label}</p>
        <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center', bg)}>
          <Icon className={cn('w-4 h-4', color)} />
        </div>
      </div>
      <p className="text-[1.75rem] font-bold tracking-tight text-gray-900 leading-none">{value}</p>
      {delta !== undefined && deltaLabel && (
        <div className="flex items-center gap-1 mt-2">
          {isUp ? <ArrowUpRight className="w-3 h-3 text-emerald-500" /> : <ArrowDownRight className="w-3 h-3 text-red-400" />}
          <span className={cn('text-xs font-semibold', isUp ? 'text-emerald-600' : 'text-red-500')}>
            {isUp ? '+' : ''}{delta.toFixed(0)}%
          </span>
          <span className="text-xs text-gray-400">{deltaLabel}</span>
        </div>
      )}
      {extra && <p className="text-xs text-gray-400 mt-1.5">{extra}</p>}
    </div>
  );
}

/** Old single key shared by every branch; now each restaurant has its own. */
const LEGACY_DAILY_GOAL_KEY = 'menius-daily-goal';

/** "$", "€", "S/"… for the currency input prefix. Falls back to the ISO code. */
function currencySymbol(currency: string): string {
  try {
    const part = new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0)
      .find((p) => p.type === 'currency');
    return part?.value ?? currency;
  } catch {
    return currency;
  }
}

function RevenueGoal({ salesToday, currency, restaurantId }: { salesToday: number; currency: string; restaurantId: string }) {
  const { t, locale } = useDashboardLocale();
  const storageKey = `menius-daily-goal-${restaurantId}`;
  const [goal, setGoal] = useState(() => {
    if (typeof window === 'undefined') return 0;
    const own = localStorage.getItem(storageKey);
    if (own !== null) return parseFloat(own) || 0;
    // Migrate the old shared goal to the first branch that opens Home, then drop it
    // so the other branches don't inherit it.
    const legacy = localStorage.getItem(LEGACY_DAILY_GOAL_KEY);
    if (legacy !== null) {
      localStorage.setItem(storageKey, legacy);
      localStorage.removeItem(LEGACY_DAILY_GOAL_KEY);
      return parseFloat(legacy) || 0;
    }
    return 0;
  });
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState('');

  const save = () => {
    const v = parseFloat(input);
    if (v > 0) { setGoal(v); localStorage.setItem(storageKey, String(v)); }
    setEditing(false);
  };

  const pct = goal > 0 ? Math.min((salesToday / goal) * 100, 100) : 0;
  const reached = pct >= 100;

  return (
    <div className="dash-card p-4">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2">
          <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center', reached ? 'bg-emerald-50' : 'bg-gray-50')}>
            <Target className={cn('w-4 h-4', reached ? 'text-emerald-500' : 'text-gray-400')} />
          </div>
          <div>
            <p className="text-[13px] font-semibold text-gray-700">{t.home_dailyGoal}</p>
            {goal > 0 && <p className="text-[11px] text-gray-400">{pct.toFixed(0)}% {t.home_completed}</p>}
          </div>
        </div>
        {editing ? (
          <div className="flex items-center gap-1.5">
            <span className="text-sm text-gray-400">{currencySymbol(currency)}</span>
            <input value={input} onChange={e => setInput(e.target.value)} type="number" min="1" autoFocus
              onKeyDown={e => e.key === 'Enter' && save()}
              className="w-24 px-2 py-1 rounded-lg border border-gray-200 text-sm text-right focus:outline-hidden focus:ring-1 focus:ring-emerald-500" />
            <button onClick={save} className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white text-xs font-bold">OK</button>
            <button onClick={() => setEditing(false)} className="text-xs text-gray-400">✕</button>
          </div>
        ) : goal > 0 ? (
          <div className="flex items-center gap-2">
            <span className={cn('text-sm font-bold', reached ? 'text-emerald-600' : 'text-gray-900')}>
              {formatPrice(salesToday, currency, locale)}
              <span className="text-gray-400 font-normal"> / {formatPrice(goal, currency, locale)}</span>
            </span>
            <button onClick={() => { setEditing(true); setInput(String(goal)); }} className="text-[11px] text-gray-400 hover:text-gray-600">✎</button>
          </div>
        ) : (
          <button onClick={() => { setEditing(true); setInput('1000'); }} className="text-xs text-emerald-600 font-medium hover:text-emerald-700">
            {t.home_setGoal}
          </button>
        )}
      </div>
      {goal > 0 && (
        <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
          <div
            className={cn('h-full rounded-full transition-all duration-700', reached ? 'bg-emerald-500' : pct >= 75 ? 'bg-emerald-400' : 'bg-emerald-300')}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      {reached && <p className="text-[11px] text-emerald-600 font-semibold mt-1.5">{t.home_goalReached}</p>}
    </div>
  );
}

function EmptyRestaurantCTA({ restaurantSlug }: { restaurantSlug: string }) {
  const { t } = useDashboardLocale();
  const [seeding, setSeeding] = useState(false);
  const [seeded, setSeeded] = useState(false);
  const [error, setError] = useState('');

  const handleSeed = async () => {
    setSeeding(true);
    setError('');
    try {
      const { reseedMyRestaurant } = await import('@/lib/actions/restaurant');
      const result = await reseedMyRestaurant();
      if (result?.error) {
        setError(result.error);
      } else {
        setSeeded(true);
        setTimeout(() => window.location.reload(), 1200);
      }
    } catch {
      setError(t.home_errorGenerating);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-linear-to-br from-emerald-50 to-gray-50 p-6 text-center">
      <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center mx-auto mb-4">
        <Sparkles className="w-7 h-7 text-emerald-600" />
      </div>
      <h3 className="text-lg font-bold text-gray-900 mb-1">
        {seeded ? t.home_sampleMenuCreated : t.home_restaurantReady}
      </h3>
      <p className="text-sm text-gray-500 max-w-md mx-auto mb-5">
        {seeded
          ? t.home_sampleMenuDesc
          : t.home_readyDesc}
      </p>
      {error && (
        <p className="text-xs text-red-400 mb-3">{error}</p>
      )}
      {!seeded && (
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-600 transition-colors shadow-lg shadow-emerald-500/20 disabled:opacity-50"
          >
            {seeding ? (
              <>
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                {t.home_generating}
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {t.home_loadSampleMenu}
              </>
            )}
          </button>
          <Link
            href="/app/menu/products"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            {t.home_addManually}
          </Link>
        </div>
      )}
      {seeded && (
        <div className="flex items-center justify-center gap-3">
          <Link
            href="/app/menu/products"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold hover:bg-emerald-600 transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            {t.home_viewMyProducts}
          </Link>
          <Link
            href={`/${restaurantSlug}`}
            target="_blank"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            {t.home_viewMyMenu}
          </Link>
        </div>
      )}
    </div>
  );
}

function QuickLink({ href, label, icon: Icon }: { href: string; label: string; icon: any }) {
  return (
    <Link href={href} className="dash-card flex items-center gap-3 p-4 transition-all group">
      <div className="w-10 h-10 rounded-lg bg-gray-50 flex items-center justify-center group-hover:bg-emerald-50 transition-colors">
        <Icon className="w-5 h-5 text-gray-400 group-hover:text-emerald-600 transition-colors" />
      </div>
      <span className="font-medium text-[13px] text-gray-600 group-hover:text-gray-900 transition-colors">{label}</span>
      <ArrowRight className="w-4 h-4 text-gray-300 ml-auto group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-all" />
    </Link>
  );
}

/* ─── Analytics Section ─── */

function AnalyticsSection({ analytics, currency }: { analytics: AnalyticsData; currency: string }) {
  const { t, locale } = useDashboardLocale();
  const [chartMode, setChartMode] = useState<'revenue' | 'orders'>('revenue');
  const { chartData, hourlyData, topProducts, orderTypeCounts } = analytics;

  const totalWeekRevenue = chartData.reduce((s, d) => s + d.revenue, 0);
  const totalWeekOrders = chartData.reduce((s, d) => s + d.orders, 0);
  const maxVal = Math.max(...chartData.map((d) => (chartMode === 'revenue' ? d.revenue : d.orders)), 1);

  const totalOrders = orderTypeCounts.dine_in + orderTypeCounts.pickup + orderTypeCounts.delivery;
  const orderTypeSlices = [
    { label: t.analytics_dineIn, value: orderTypeCounts.dine_in, color: '#10b981' },
    { label: t.analytics_pickup, value: orderTypeCounts.pickup, color: '#6366f1' },
    { label: t.analytics_delivery, value: orderTypeCounts.delivery, color: '#f59e0b' },
  ].filter((s) => s.value > 0);

  const maxHourly = Math.max(...hourlyData.map((h) => h.count), 1);
  const peakHour = hourlyData.reduce((best, h) => (h.count > best.count ? h : best), hourlyData[0]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-4 h-4 text-gray-400" />
        <h2 className="font-semibold text-[15px] text-gray-900">{t.analytics_title}</h2>
        <span className="text-xs text-gray-400 ml-1">{t.analytics_last7days}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Revenue / Orders chart */}
        <div className="lg:col-span-2 dash-card p-5">
          <div className="flex items-center justify-between mb-1">
            <div>
              <p className="text-2xl font-bold text-gray-900 tracking-tight">
                {chartMode === 'revenue' ? formatPrice(totalWeekRevenue, currency, locale) : totalWeekOrders}
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {chartMode === 'revenue' ? t.analytics_revenue7d : t.analytics_orders7d}
              </p>
            </div>
            <div className="flex rounded-lg bg-gray-100 p-0.5">
              <button
                onClick={() => setChartMode('revenue')}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-medium transition-all',
                  chartMode === 'revenue' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-700'
                )}
              >
                {t.analytics_revenue}
              </button>
              <button
                onClick={() => setChartMode('orders')}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-medium transition-all',
                  chartMode === 'orders' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-700'
                )}
              >
                {t.analytics_orders}
              </button>
            </div>
          </div>

          {/* Bar chart */}
          <div className="mt-4 flex gap-1.5 sm:gap-2 h-48 sm:h-40">
            {chartData.map((d, i) => {
              const val = chartMode === 'revenue' ? d.revenue : d.orders;
              const pct = maxVal > 0 ? (val / maxVal) * 100 : 0;
              // The server builds the 7 days in the restaurant's timezone ending today,
              // so today is always the last bar (comparing with the browser's UTC date
              // left no bar highlighted in the evening in the Americas).
              const isToday = i === chartData.length - 1;
              return (
                <div key={d.date} className="flex-1 min-w-0 flex flex-col group">
                  {/* Bar zone: shared baseline; the hover value floats on top and never
                      widens the column (a long price used to push the last bar out at 375). */}
                  <div className="relative flex-1 pt-5">
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-medium text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                      {chartMode === 'revenue' ? formatPrice(val, currency, locale) : val}
                    </span>
                    <div className="h-full flex items-end">
                      <div
                        className={cn(
                          'w-full rounded-t-md transition-all duration-300 min-h-[4px]',
                          isToday ? 'bg-emerald-500' : 'bg-emerald-200 group-hover:bg-emerald-400'
                        )}
                        style={{ height: `${Math.max(pct, 3)}%` }}
                      />
                    </div>
                  </div>
                  <span className={cn('mt-1.5 block h-4 leading-4 text-center truncate text-[11px] font-medium', isToday ? 'text-emerald-600' : 'text-gray-400')}>
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Order types donut */}
        <div className="dash-card p-5 flex flex-col">
          <div className="flex items-center gap-2 mb-3">
            <PieChart className="w-3.5 h-3.5 text-gray-400" />
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t.analytics_orderType}</p>
          </div>
          {totalOrders === 0 ? (
            <div className="flex-1 flex items-center justify-center">
              <p className="text-xs text-gray-400">{t.analytics_noDataYet}</p>
            </div>
          ) : (
            <>
              <div className="flex-1 flex items-center justify-center">
                <DonutChart slices={orderTypeSlices} total={totalOrders} />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3">
                {orderTypeSlices.map((s) => (
                  <div key={s.label} className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                    <span className="text-xs text-gray-600">{s.label}</span>
                    <span className="text-xs font-semibold text-gray-900">{Math.round((s.value / totalOrders) * 100)}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top products */}
        <div className="dash-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t.analytics_topProducts}</p>
          </div>
          {topProducts.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">{t.analytics_noDataYet}</p>
          ) : (
            <div className="space-y-2.5">
              {topProducts.map((p, i) => {
                const pct = (p.qty / topProducts[0].qty) * 100;
                return (
                  <div key={p.name} className="flex items-center gap-3">
                    <span className="text-xs font-bold text-gray-300 w-4 text-right">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium text-gray-700 truncate">{p.name}</span>
                        <span className="text-xs font-semibold text-gray-500 tabular-nums ml-2">{p.qty} {t.home_units}</span>
                      </div>
                      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-500',
                            i === 0 ? 'bg-emerald-500' : i === 1 ? 'bg-emerald-400' : 'bg-emerald-300'
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Hourly distribution */}
        <div className="dash-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-gray-400" />
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t.analytics_peakHours}</p>
            </div>
            {peakHour && peakHour.count > 0 && (
              <span className="text-xs text-emerald-600 font-medium bg-emerald-50 px-2 py-0.5 rounded-full">
                {t.analytics_peak}: {peakHour.hour}
              </span>
            )}
          </div>
          {/* Each column: space for the hover count on top, a bar area whose bottom is
              the shared baseline, and a fixed-height label row (empty on most hours) so
              labelled hours don't push their bar up. Bars are % of the bar area: the
              tallest one fills it exactly and never leaves the card. */}
          <div className="flex gap-px h-32">
            {hourlyData.map((h) => {
              const pct = maxHourly > 0 ? (h.count / maxHourly) * 100 : 0;
              const hour = parseInt(h.hour);
              const isActive = hour >= 8 && hour <= 22;
              if (!isActive && h.count === 0) return null;
              return (
                <div key={h.hour} className="flex-1 flex flex-col group min-w-0">
                  <div className="relative flex-1 mt-3.5">
                    <span
                      className="absolute inset-x-0 text-center text-[9px] leading-3 font-medium text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity"
                      style={{ bottom: `calc(${pct}% + 2px)` }}
                    >
                      {h.count}
                    </span>
                    <div
                      className={cn(
                        'absolute inset-x-0 bottom-0 rounded-t transition-all duration-200 min-h-[2px]',
                        h.count === peakHour?.count && h.count > 0
                          ? 'bg-emerald-500'
                          : h.count > 0
                            ? 'bg-emerald-200 group-hover:bg-emerald-400'
                            : 'bg-gray-100'
                      )}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="mt-1 h-3.5 text-center text-[9px] leading-3.5 text-gray-400">
                    {hour % 3 === 0 ? hour : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── SVG Donut ─── */

function DonutChart({ slices, total }: { slices: { label: string; value: number; color: string }[]; total: number }) {
  const size = 100;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="transform -rotate-90">
      {slices.map((slice) => {
        const pct = slice.value / total;
        const dashLength = pct * circumference;
        const dashGap = circumference - dashLength;
        const currentOffset = offset;
        offset += dashLength;
        return (
          <circle
            key={slice.label}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={slice.color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${dashLength} ${dashGap}`}
            strokeDashoffset={-currentOffset}
            strokeLinecap="round"
            className="transition-all duration-500"
          />
        );
      })}
    </svg>
  );
}

function HealthScoreWidget({ score, checks }: { score: number; checks: { label: string; ok: boolean }[] }) {
  const { t } = useDashboardLocale();
  const failing = checks.filter(c => !c.ok);
  const color = score >= 80 ? 'text-emerald-600' : score >= 50 ? 'text-amber-500' : 'text-red-500';
  const ringColor = score >= 80 ? 'stroke-emerald-500' : score >= 50 ? 'stroke-amber-400' : 'stroke-red-400';
  const bgColor = score >= 80 ? 'bg-emerald-50 border-emerald-200' : score >= 50 ? 'bg-amber-50 border-amber-200' : 'bg-red-50 border-red-200';

  const size = 72;
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (score / 100) * circumference;

  return (
    <div className={cn('dash-card p-4 flex items-center gap-4 border', bgColor)}>
      {/* Ring */}
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={strokeWidth} className="text-gray-100" />
          <circle
            cx={size / 2} cy={size / 2} r={radius} fill="none"
            strokeWidth={strokeWidth}
            strokeDasharray={`${dash} ${circumference - dash}`}
            strokeLinecap="round"
            className={ringColor}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={cn('text-lg font-bold tabular-nums', color)}>{score}</span>
        </div>
      </div>

      {/* Text */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <Heart className={cn('w-3.5 h-3.5', color)} />
          <p className="text-sm font-semibold text-gray-800">{t.home_healthScore}</p>
        </div>
        <p className="text-xs text-gray-400">{t.home_healthScoreDesc}</p>
        {failing.length > 0 && (
          <div className="mt-2 space-y-1">
            {failing.slice(0, 3).map(c => (
              <div key={c.label} className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                <span className="text-[11px] text-gray-500 truncate">{c.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* CTA */}
      {failing.length > 0 && (
        <Link href="/app/settings" className="shrink-0 flex items-center gap-1 text-xs font-semibold text-violet-600 hover:text-violet-700">
          {t.home_healthImproveTip}
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
  );
}

function ShareMenuButton({ slug, name, storeLocale }: { slug: string; name: string; storeLocale?: string | null }) {
  const { t } = useDashboardLocale();
  // What gets posted is read by the restaurant's customers: it follows the store's
  // language, while the modal itself follows the panel's.
  const storeT = getDashboardTranslations(storeLocale === 'en' ? 'en' : 'es');
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuUrl = typeof window !== 'undefined' ? `${window.location.origin}/${slug}` : `https://menius.app/${slug}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(menuUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback
    }
  };

  const shareFacebook = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(menuUrl)}`, '_blank');
  };

  const shareX = () => {
    const text = encodeURIComponent(storeT.t3a_shareTweet.replace('{name}', name));
    window.open(`https://x.com/intent/tweet?text=${text}&url=${encodeURIComponent(menuUrl)}`, '_blank');
  };

  const shareNative = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try { await navigator.share({ title: name, text: storeT.t3a_shareNative.replace('{name}', name), url: menuUrl }); }
      catch { /* user cancelled */ }
    } else {
      copyLink();
    }
  };

  const channels: { label: string; icon: React.ReactNode; onClick: () => void; accent: string; sub: string; closesModal: boolean }[] = [
    {
      label: copied ? (t.home_copied ?? '¡Copiado!') : (t.home_copyLink ?? 'Copiar link'),
      icon: copied
        ? <Check className="w-4 h-4 text-emerald-500" />
        : <Copy className="w-4 h-4 text-gray-500" />,
      onClick: copyLink,
      accent: copied ? 'bg-emerald-50 border-emerald-200' : 'hover:bg-gray-50',
      sub: menuUrl.replace('https://', ''),
      closesModal: false, // stays open to show "¡Copiado!" feedback
    },
    {
      label: 'Facebook',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" style={{ color: '#1877F2' }}>
          <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z" />
        </svg>
      ),
      onClick: shareFacebook,
      accent: 'hover:bg-[#1877F2]/5',
      sub: t.t3a_shareFacebookSub,
      closesModal: true,
    },
    {
      label: 'X / Twitter',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" style={{ color: '#000' }}>
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.713 5.809 5.45-5.809zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
      onClick: shareX,
      accent: 'hover:bg-gray-50',
      sub: t.t3a_shareXSub,
      closesModal: true,
    },
    {
      label: t.home_moreOptions ?? 'Más opciones',
      icon: <Share2 className="w-4 h-4 text-gray-400" />,
      onClick: shareNative,
      accent: 'hover:bg-gray-50',
      sub: t.t3a_shareMoreSub,
      closesModal: true,
    },
  ];

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 text-gray-500 text-sm font-medium hover:bg-gray-50 hover:text-gray-700 transition-colors"
      >
        <Share2 className="w-4 h-4" />
        {t.home_share}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={() => setOpen(false)} />

          {/* Modal */}
          <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-4 duration-200">
            {/* Header */}
            <div className="px-5 pt-5 pb-4 border-b border-gray-100">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-0.5">{t.t3a_shareTitle}</p>
                  <p className="text-base font-semibold text-gray-900 leading-snug">{name}</p>
                </div>
                <button
                  onClick={() => setOpen(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 transition-colors text-gray-500"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>

            {/* Channels */}
            <div className="p-2">
              {channels.map((ch) => (
                <button
                  key={ch.label}
                  onClick={() => { ch.onClick(); if (ch.closesModal) setOpen(false); }}
                  className={cn(
                    'w-full flex items-center gap-3.5 px-3.5 py-3 rounded-xl transition-colors text-left border',
                    copied && !ch.closesModal ? 'bg-emerald-50 border-emerald-200' : `border-transparent ${ch.accent}`
                  )}
                >
                  <span className="shrink-0 w-8 h-8 flex items-center justify-center rounded-xl bg-gray-50 border border-gray-100">
                    {ch.icon}
                  </span>
                  <span className="flex flex-col min-w-0">
                    <span className="text-sm font-medium text-gray-800 leading-tight">{ch.label}</span>
                    <span className="text-xs text-gray-400 truncate leading-tight mt-0.5">{ch.sub}</span>
                  </span>
                </button>
              ))}
            </div>

            {/* Footer hint */}
            <div className="px-5 pb-5 pt-1">
              <p className="text-[11px] text-gray-300 text-center leading-relaxed">
                {t.t3a_shareFooter}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
