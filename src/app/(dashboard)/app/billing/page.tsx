'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ExternalLink,
  Check,
  AlertTriangle,
  Clock,
  CreditCard,
  X,
  Download,
  ChevronRight,
  Package,
  LayoutGrid,
  Sparkles,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import {
  PLANS,
  isSellablePlan,
  resolvePlanId,
  getIntervalByStripePrice,
  type PlanId,
  type BillingInterval,
} from '@/lib/plans';
import { PricingTable } from '@/components/shared/PricingTable';
import { formatRegionAmount } from '@/lib/pricing-regions';
import type { BillingPriceInfo } from '@/lib/billing/region-price';
import { checkoutTrialEndMs } from '@/lib/billing/checkout-trial';

/* ─── Types ─── */

interface SubscriptionData {
  plan_id: string;
  status: string;
  stripe_price_id: string | null;
  current_period_end: string;
  trial_end: string | null;
  canceled_at: string | null;
  /** Cancelación programada (el plan sigue hasta esa fecha). */
  cancel_at: string | null;
  stripe_subscription_id: string | null;
}

interface Invoice {
  id: string;
  number: string | null;
  amount_paid: number;
  currency: string;
  status: string | null;
  created: number;
  invoice_pdf: string | null;
  hosted_invoice_url?: string | null;
}

interface UsageData {
  products: number;
  categories: number;
  tables: number;
  // Límites efectivos que aplica el backend (getEffectivePlanLimits).
  limits?: { maxProducts: number; maxTables: number };
}

/* ─── Status config ─── */

function getStatusMap(t: ReturnType<typeof useDashboardLocale>['t']) {
  return {
    trialing: { label: t.billing_statusTrialing, color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200', dot: 'bg-blue-500' },
    active: { label: t.billing_statusActive, color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200', dot: 'bg-emerald-500' },
    past_due: { label: t.billing_statusPastDue, color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200', dot: 'bg-amber-500' },
    canceled: { label: t.billing_statusCanceled, color: 'text-red-700', bg: 'bg-red-50 border-red-200', dot: 'bg-red-500' },
    unpaid: { label: t.billing_statusUnpaid, color: 'text-red-700', bg: 'bg-red-50 border-red-200', dot: 'bg-red-500' },
    incomplete: { label: t.billing_statusIncomplete, color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200', dot: 'bg-gray-400' },
  } as Record<string, { label: string; color: string; bg: string; dot: string }>;
}

function getInvStatus(t: ReturnType<typeof useDashboardLocale>['t']) {
  return {
    paid: { label: t.billing_invPaid, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    open: { label: t.billing_invOpen, cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    uncollectible: { label: t.billing_invUncollectible, cls: 'bg-red-50 text-red-700 border-red-200' },
    void: { label: t.billing_invVoid, cls: 'bg-gray-50 text-gray-500 border-gray-200' },
    draft: { label: t.billing_invDraft, cls: 'bg-gray-50 text-gray-500 border-gray-200' },
  } as Record<string, { label: string; cls: string }>;
}

/* ─── Helpers ─── */

function formatCurrency(cents: number, currency: string, uiLocale: 'en' | 'es' = 'es') {
  return new Intl.NumberFormat(uiLocale === 'en' ? 'en-US' : 'es-MX', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: 0,
  }).format(cents / 100);
}

function formatDate(ts: number, uiLocale: 'en' | 'es' = 'es') {
  return new Date(ts * 1000).toLocaleDateString(uiLocale === 'en' ? 'en-US' : 'es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/* ─── Usage Meter ─── */

function UsageMeter({
  label,
  icon: Icon,
  value,
  limit,
  unlimitedLabel,
}: {
  label: string;
  icon: React.ElementType;
  value: number;
  limit: number;
  unlimitedLabel: string;
}) {
  const isUnlimited = limit === -1;
  const pct = isUnlimited ? Math.min(value / 100, 1) * 30 : Math.min(value / limit, 1) * 100;
  const barColor =
    isUnlimited || pct < 70 ? 'bg-emerald-500' : pct < 90 ? 'bg-amber-500' : 'bg-red-500';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <Icon className="w-4 h-4 text-gray-400" />
          {label}
        </div>
        <span className="text-sm tabular-nums text-gray-500">
          {value} / {isUnlimited ? <span className="text-emerald-600 font-medium">{unlimitedLabel}</span> : limit}
        </span>
      </div>
      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
        <div
          className={cn('h-full rounded-full transition-all duration-700 ease-out', barColor)}
          style={{ width: `${Math.max(pct, 2)}%` }}
        />
      </div>
    </div>
  );
}

/* ─── Main Component ─── */

export default function BillingPage() {
  const { t, locale } = useDashboardLocale();
  const STATUS_MAP = getStatusMap(t);
  const INV_STATUS = getInvStatus(t);
  const searchParams = useSearchParams();
  const [sub, setSub] = useState<SubscriptionData | null>(null);
  // Precio de Pro en la región del restaurante (moneda local, "+ IVA"): lo arma el servidor.
  const [pricing, setPricing] = useState<BillingPriceInfo | null>(null);
  const [effectivePlanId, setEffectivePlanId] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [usage, setUsage] = useState<UsageData | null>(null);
  // Tarjeta "0% de comisión de MENIUS": cuánto entró online este mes.
  const [commissions, setCommissions] = useState<{
    isTrial: boolean;
    currency: string;
    thisMonth: { onlineRevenue: number; orderCount: number };
    prevMonth: { onlineRevenue: number; orderCount: number };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<'success' | 'cancel' | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  // Mensual/anual: lo comparten el botón "Suscribirse" de arriba y la tabla de planes,
  // así el botón cobra lo que el dueño eligió (antes era siempre mensual).
  const [chosenInterval, setChosenInterval] = useState<BillingInterval>('monthly');

  useEffect(() => {
    const checkout = searchParams.get('checkout');
    if (checkout === 'success') setBanner('success');
    else if (checkout === 'cancel') setBanner('cancel');

    if (checkout) {
      const timer = setTimeout(() => setBanner(null), 8000);
      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  const autoCheckoutTriggered = useRef(false);

  useEffect(() => {
    Promise.all([
      fetch('/api/billing/subscription').then((r) => r.json()),
      fetch('/api/billing/invoices').then((r) => r.json()),
      fetch('/api/billing/usage').then((r) => r.json()),
      fetch('/api/billing/commissions').then((r) => r.json()),
    ])
      .then(([subData, invData, usageData, commData]) => {
        setSub(subData.subscription ?? null);
        setPricing(subData.pricing ?? null);
        setEffectivePlanId(subData.effectivePlanId ?? null);
        setInvoices(invData.invoices ?? []);
        setUsage(usageData);
        setCommissions(commData ?? null);
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
        setError(t.billing_connectionError);
      });
  }, [t.billing_connectionError]);

  const handlePlanSelect = useCallback(
    async (planId: PlanId, interval: BillingInterval) => {
      setActionLoading(planId);
      setError(null);
      try {
        const hasLiveSub = sub?.stripe_subscription_id &&
          (sub.status === 'active' || sub.status === 'past_due');

        if (hasLiveSub) {
          const res = await fetch('/api/billing/change-plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ plan_id: planId, interval }),
          });
          const data = await res.json();
          if (data.success) {
            window.location.reload();
          } else {
            setError(data.error || t.billing_noCheckout);
            setActionLoading(null);
          }
        } else {
          const res = await fetch('/api/billing/create-checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ plan_id: planId, interval }),
          });
          const data = await res.json();
          if (data.url) window.location.href = data.url;
          else {
            setError(data.error || t.billing_noCheckout);
            setActionLoading(null);
          }
        }
      } catch {
        setError(t.billing_connectionError);
        setActionLoading(null);
      }
    },
    [sub, t.billing_connectionError, t.billing_noCheckout],
  );

  // Auto-trigger Stripe Checkout when arriving from onboarding with a paid plan
  // (e.g. /app/billing?autoCheckout=pro). Fires once after subscription data loads.
  useEffect(() => {
    if (autoCheckoutTriggered.current) return;
    if (loading) return;
    const rawPlanParam = searchParams.get('autoCheckout');
    if (!rawPlanParam) return;
    // Links viejos pueden traer starter/business (o sus alias legacy): un solo
    // plan a la venta, así que se tratan como Pro.
    const planParam = ['starter', 'business', 'basic', 'enterprise'].includes(rawPlanParam)
      ? 'pro'
      : rawPlanParam;
    if (!isSellablePlan(planParam)) return;
    const hasLiveSub = sub?.stripe_subscription_id && (sub.status === 'active' || sub.status === 'past_due');
    if (hasLiveSub) return;
    autoCheckoutTriggered.current = true;
    // Clean URL so refresh/bookmark doesn't re-trigger checkout
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('autoCheckout');
      window.history.replaceState({}, '', url.toString());
    }
    handlePlanSelect(planParam as PlanId, 'monthly');
  }, [loading, sub, searchParams, handlePlanSelect]);

  /** flow 'cancel': Stripe abre directo la pantalla de cancelar esta suscripción. */
  const handlePortal = useCallback(async (flow?: 'cancel') => {
    setActionLoading('portal');
    setError(null);
    try {
      const res = await fetch('/api/billing/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(flow ? { flow } : {}),
      });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else {
        setError(data.error || t.billing_noCheckout);
        setActionLoading(null);
      }
    } catch {
      setError(t.billing_connectionError);
      setActionLoading(null);
    }
  }, [t.billing_connectionError, t.billing_noCheckout]);

  /* ─── Loading state ─── */
  if (loading) {
    return (
      <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
        <div className="h-8 w-48 rounded-lg bg-gray-100" />
        <div className="h-56 rounded-2xl bg-gray-100" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="h-24 rounded-xl bg-gray-100" />
          <div className="h-24 rounded-xl bg-gray-100" />
          <div className="h-24 rounded-xl bg-gray-100" />
        </div>
      </div>
    );
  }

  const resolvedId = sub ? resolvePlanId(sub.plan_id) : 'free';
  const isFreePlan = !sub || sub.plan_id === 'free' || sub.status === 'free' || sub.status === 'canceled';
  // Prueba vencida/cancelada: la fila queda plan_id='pro' status='canceled', pero la cuenta es Free.
  const planInfo = isFreePlan ? PLANS.free : resolvedId ? (PLANS[resolvedId] ?? PLANS.free) : PLANS.free;
  const statusInfo = isFreePlan
      ? { label: t.billing_freePlanLabel, color: 'text-gray-600', bg: 'bg-gray-50 border-gray-200', dot: 'bg-gray-400' }
      : sub ? (STATUS_MAP[sub.status] ?? STATUS_MAP.incomplete) : null;
  const isTrialing = sub?.status === 'trialing';
  // Pago vencido y ya pasó la gracia: el plan sigue (Stripe reintenta) pero las funciones están pausadas.
  const isPaidPaused = sub?.status === 'past_due' && effectivePlanId === 'free';
  // Se suscribió durante la prueba: Stripe la deja en trialing y cobra solo al terminar.
  const isTrialSubscribed = isTrialing && !!sub?.stripe_subscription_id;
  const isActive = sub?.status === 'active';
  // Canceló pero el plan sigue hasta cancel_at (Stripe lo termina ese día sin cobrar).
  // past_due: Stripe todavía puede reintentar la factura abierta, así que la
  // nota "no habrá más cobros" no aplica; se ve el aviso de pago pendiente.
  const cancelAtIso = sub && sub.status !== 'canceled' && sub.status !== 'past_due' ? sub.cancel_at : null;
  const cancelAtLabel = cancelAtIso
    ? new Date(cancelAtIso).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
    : '';
  // El intervalo lo resuelve el servidor (los IDs de Price no llegan al navegador).
  const billingInterval: BillingInterval = pricing?.interval
    ?? (sub?.stripe_price_id ? getIntervalByStripePrice(sub.stripe_price_id) : 'monthly');
  // Pro: monto y moneda de la región. Planes legacy (Starter/Business, plan 4%): USD.
  const planPricing = resolvedId === 'pro' && pricing
    ? { currency: pricing.currency, amounts: { monthly: pricing.monthly, annual: pricing.annual }, taxNote: pricing.taxNote }
    : { currency: 'USD' as const, amounts: planInfo.price, taxNote: null };
  const planTaxNote = planPricing.taxNote ? ` ${planPricing.taxNote[locale]}` : '';
  // Primer cobro si se suscribe ahora: la MISMA fecha que create-checkout le pasa a
  // Stripe (fin de la prueba, o 48 h si queda menos; null = la prueba ya terminó).
  const firstChargeMs = isTrialing && !isTrialSubscribed ? checkoutTrialEndMs(sub?.trial_end) : null;
  const firstChargeLabel = firstChargeMs !== null
    ? new Date(firstChargeMs).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
    : '';
  // Lo que cobra "Suscribirse" con el periodo elegido: "$149/mes" o "$1,490/año".
  const chosenAmountLabel = `${formatRegionAmount(planPricing.amounts[chosenInterval], planPricing.currency, locale)}/${
    chosenInterval === 'annual' ? t.billing_perYear : t.billing_perMonth}`;
  const daysLeft = sub?.trial_end
    ? Math.max(0, Math.ceil((new Date(sub.trial_end).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;
  const periodEnd = sub?.current_period_end
    ? new Date(sub.current_period_end).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';
  // Mismo formato que el aviso por email (trialChargeNotice): "martes, 15 de diciembre".
  const trialEndLabel = sub?.trial_end
    ? new Date(sub.trial_end).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-MX', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
    : '';

  // Free: los límites que aplica el backend (incluye Free legacy), no los del plan guardado.
  const planLimits = isFreePlan && usage?.limits
    ? usage.limits
    : planInfo
      ? planInfo.limits
      : { maxProducts: -1, maxTables: 10, maxUsers: 1, maxCategories: -1 };

  return (
    <div className="max-w-5xl mx-auto">
      {/* ─── Header ─── */}
      <div className="mb-8">
        <h1 className="dash-heading">{t.billing_title}</h1>
        <p className="text-gray-500 mt-1">{t.billing_subtitle}</p>
      </div>

      {/* ─── Checkout banners ─── */}
      {banner === 'success' && (
        <div className="mb-6 flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-4 animate-fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <p className="text-sm font-medium text-emerald-800 flex-1">
            {t.billing_subscriptionActivated}
          </p>
          <button onClick={() => setBanner(null)} className="text-emerald-400 hover:text-emerald-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {banner === 'cancel' && (
        <div className="mb-6 flex items-center gap-3 rounded-xl bg-amber-50 border border-amber-200 p-4 animate-fade-in">
          <XCircle className="w-5 h-5 text-amber-600 shrink-0" />
          <p className="text-sm font-medium text-amber-800 flex-1">
            {t.billing_processCancelled}
          </p>
          <button onClick={() => setBanner(null)} className="text-amber-400 hover:text-amber-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ─── Error ─── */}
      {error && (
        <div className="mb-6 flex items-center gap-3 rounded-xl bg-red-50 border border-red-200 p-4">
          <AlertTriangle className="w-5 h-5 text-red-500 shrink-0" />
          <p className="text-sm text-red-700 flex-1">{error}</p>
          <button onClick={() => setError(null)} className="text-red-300 hover:text-red-500">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ─── Current plan card ─── always shown, even on free ─── */}
      {planInfo && statusInfo && (
        <div className="relative overflow-hidden rounded-2xl border border-gray-200 bg-white mb-6">
          <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-emerald-400 via-teal-400 to-cyan-400" />

          <div className="p-6 sm:p-8">
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
              {/* Left: plan info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-linear-to-br from-emerald-500 to-teal-600 text-white">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-0.5">
                      {locale === 'en' ? 'Current plan' : 'Plan actual'}
                    </p>
                    <h2 className="text-xl font-bold text-gray-900">{planInfo.name}</h2>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border',
                        statusInfo.bg, statusInfo.color,
                      )}>
                        <span className={cn('w-1.5 h-1.5 rounded-full', statusInfo.dot)} />
                        {statusInfo.label}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Price */}
                <div className="mb-4">
                  {isFreePlan ? (
                    <div>
                      <span className="text-4xl font-extrabold text-gray-900 tracking-tight">
                        {t.billing_freePrice}
                      </span>
                      <p className="text-sm text-gray-500 mt-1">
                        {locale === 'en'
                          ? 'No subscription required. Limited to basic features.'
                          : 'Sin suscripción. Funciones básicas incluidas.'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <span className="text-4xl font-extrabold text-gray-900 tracking-tight">
                        {formatRegionAmount(planPricing.amounts[billingInterval], planPricing.currency, locale)}
                      </span>
                      <span className="text-gray-400 ml-1">
                        /{billingInterval === 'annual' ? t.billing_perYear : t.billing_perMonth}{planTaxNote}
                      </span>
                      {billingInterval === 'annual' && (
                        <span className="ml-3 text-sm text-emerald-600 font-medium">
                          {formatRegionAmount(Math.round(planPricing.amounts.annual / 12), planPricing.currency, locale)}/{t.billing_monthEquiv}
                        </span>
                      )}
                    </>
                  )}
                </div>

                {/* Canceló: lo primero que tiene que leer es que no se le cobra. */}
                {cancelAtLabel && (
                  <div className="mb-4 p-3 rounded-xl bg-gray-50 border border-gray-200 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-gray-500 shrink-0 mt-0.5" />
                    <p className="text-sm text-gray-700">
                      {(isTrialing ? t.billing_trialCanceledNote : t.billing_paidCanceledNote)
                        .replace('{plan}', planInfo.name)
                        .replace('{date}', cancelAtLabel)}
                    </p>
                  </div>
                )}

                {/* Suscrito durante la prueba: el plan arranca y se cobra al terminar */}
                {isTrialSubscribed && trialEndLabel && !cancelAtLabel && (
                  <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <p className="text-sm text-emerald-800">
                      {t.billing_trialSubscribedNote
                        .replace('{plan}', planInfo.name)
                        .replace('{date}', trialEndLabel)}
                    </p>
                  </div>
                )}

                {/* Trial bar */}
                {isTrialing && !isTrialSubscribed && (
                  <div className="mb-4 space-y-2">
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-100">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-2">
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 text-blue-600" />
                          <span className="text-sm font-semibold text-blue-800">{t.billing_trialPeriod}</span>
                        </div>
                        {/* La fecha, no "N días": Billing contaba 14 y Stripe 13 el mismo día. */}
                        {trialEndLabel && (
                          <span className={cn(
                            'text-sm font-bold text-right',
                            daysLeft <= 3 ? 'text-amber-600' : 'text-blue-700',
                          )}>
                            {locale === 'en' ? `Ends ${trialEndLabel}` : `Termina el ${trialEndLabel}`}
                          </span>
                        )}
                      </div>
                      <div className="h-2 rounded-full bg-blue-100 overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-500',
                            daysLeft <= 3 ? 'bg-amber-500' : 'bg-blue-500',
                          )}
                          style={{ width: `${Math.max(5, (daysLeft / 14) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <p className="text-xs text-gray-500 px-1">{t.billing_trialDowngradeNote}</p>
                  </div>
                )}

                {/* Billing date */}
                {!isTrialing && !isFreePlan && periodEnd && sub && !cancelAtLabel && (
                  <p className="text-sm text-gray-500">
                    {t.billing_nextBilling}{' '}
                    <span className="font-medium text-gray-700">{periodEnd}</span>
                  </p>
                )}

                {isPaidPaused && (
                  <p className="text-sm text-amber-700 font-medium flex items-start gap-1.5 mt-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    {t.billing_pastDuePaused}
                  </p>
                )}

                {/* Top features */}
                <div className="mt-5 pt-5 border-t border-gray-100">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(locale === 'en' ? (planInfo.features_en ?? planInfo.features) : planInfo.features).slice(0, 6).map((f) => (
                      <div key={f} className="flex items-center gap-2 text-sm text-gray-600">
                        <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        {f}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: actions */}
              <div className="flex flex-col gap-3 lg:min-w-[200px]">
                {sub?.stripe_subscription_id && (
                  <button
                    onClick={() => handlePortal()}
                    disabled={actionLoading !== null}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50 hover:border-gray-300 disabled:opacity-50 transition-all shadow-xs"
                  >
                    <ExternalLink className="w-4 h-4" />
                    {actionLoading === 'portal' ? t.billing_redirecting : t.billing_manageSubscription}
                  </button>
                )}
                {isFreePlan && (
                  <button
                    onClick={() => handlePlanSelect('pro', 'monthly')}
                    disabled={actionLoading !== null}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-linear-to-r from-emerald-600 to-teal-600 text-white text-sm font-semibold hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 transition-all shadow-md shadow-emerald-200/50"
                  >
                    <CreditCard className="w-4 h-4" />
                    {actionLoading === 'pro' ? t.billing_redirecting : (locale === 'en' ? 'Upgrade to Pro' : 'Subir a Pro')}
                  </button>
                )}
                {isTrialing && !isTrialSubscribed && (
                  <div className="flex flex-col gap-2 lg:max-w-[260px]">
                    {/* Mensual / anual a la vista: el botón cobra exactamente esto. */}
                    <div role="group" aria-label={locale === 'en' ? 'Billing period' : 'Periodo de facturación'}
                      className="grid grid-cols-2 rounded-xl bg-gray-100 p-1">
                      {(['monthly', 'annual'] as const).map((iv) => (
                        <button
                          key={iv}
                          type="button"
                          aria-pressed={chosenInterval === iv}
                          onClick={() => setChosenInterval(iv)}
                          className={cn(
                            'min-h-12 rounded-lg px-3 text-sm font-medium transition-colors',
                            chosenInterval === iv ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-700',
                          )}
                        >
                          {iv === 'monthly' ? (locale === 'en' ? 'Monthly' : 'Mensual') : (locale === 'en' ? 'Annual' : 'Anual')}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => handlePlanSelect('pro', chosenInterval)}
                      disabled={actionLoading !== null}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-linear-to-r from-emerald-600 to-teal-600 text-white text-sm font-semibold hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 transition-all shadow-md shadow-emerald-200/50"
                    >
                      <CreditCard className="w-4 h-4" />
                      {actionLoading === 'pro' ? t.billing_redirecting : t.billing_subscribeNow}
                    </button>
                    <p className="text-xs text-gray-500 leading-relaxed">
                      {firstChargeLabel
                        ? (locale === 'en'
                          ? `Nothing is charged today. The first charge of ${chosenAmountLabel}${planTaxNote} is on ${firstChargeLabel}. Cancel before then and you pay nothing.`
                          : `Hoy no se cobra nada. El primer cobro de ${chosenAmountLabel}${planTaxNote} es el ${firstChargeLabel}. Si cancelas antes, no pagas nada.`)
                        : (locale === 'en'
                          ? `Your trial has ended: ${chosenAmountLabel}${planTaxNote} is charged when you subscribe.`
                          : `Tu prueba terminó: al suscribirte se cobran ${chosenAmountLabel}${planTaxNote}.`)}
                    </p>
                  </div>
                )}
                {(isActive || isTrialSubscribed) && sub?.stripe_subscription_id && !cancelAtIso && (
                  <button
                    onClick={() => setShowCancelModal(true)}
                    disabled={actionLoading !== null}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-red-200 text-sm font-medium text-red-600 hover:bg-red-50 hover:border-red-300 disabled:opacity-50 transition-all"
                  >
                    <X className="w-4 h-4" />
                    {locale === 'en' ? 'Cancel subscription' : 'Cancelar suscripción'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Commission card (subscription plans) ─── */}
      {commissions && (
        <div className="rounded-2xl border border-gray-200 bg-white p-6 mb-6">
          {/* En el teléfono la píldora de tasa va debajo del texto: al lado le
              robaba el ancho a la columna y el título quedaba en tres renglones. */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 mb-5">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">
                {locale === 'en' ? 'MENIUS commission' : 'Comisión de MENIUS'}
              </h3>
              <p className="text-xs text-gray-400 mt-1">
                {locale === 'en'
                  ? 'Applies to online payments only. Your payment processor charges its own fee per card payment, which is deducted automatically from each payment.'
                  : 'Solo aplica a pagos online. Tu procesador de pagos cobra su propia tarifa por cada pago con tarjeta, y se descuenta automáticamente de cada pago.'}
              </p>
            </div>
            {/* Current rate badge */}
            <span className="self-start shrink-0 text-xs font-bold px-3 py-1.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">
              {commissions.isTrial
                ? (locale === 'en' ? '0% MENIUS commission — trial period' : '0% de comisión de MENIUS — período de prueba')
                : (locale === 'en' ? '0% MENIUS commission' : '0% de comisión de MENIUS')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* This month commissions */}
            <div className="rounded-xl bg-gray-50 border border-gray-100 p-4">
              <p className="text-xs text-gray-400 mb-1">
                {locale === 'en' ? 'MENIUS commission this month' : 'Comisión de MENIUS este mes'}
              </p>
              <p className="text-2xl font-bold text-gray-900 tabular-nums">
                {new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-MX', {
                  style: 'currency', currency: commissions.currency || 'USD', minimumFractionDigits: 0,
                }).format(0)}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {commissions.thisMonth.orderCount}{' '}
                {commissions.thisMonth.orderCount === 1
                  ? (locale === 'en' ? 'online order' : 'orden online')
                  : (locale === 'en' ? 'online orders' : 'órdenes online')}
              </p>
            </div>

            {/* Online revenue this month */}
            <div className="rounded-xl bg-gray-50 border border-gray-100 p-4">
              <p className="text-xs text-gray-400 mb-1">
                {locale === 'en' ? 'Online revenue (this month)' : 'Ingresos online (este mes)'}
              </p>
              <p className="text-2xl font-bold text-gray-900 tabular-nums">
                {new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-MX', {
                  style: 'currency', currency: commissions.currency || 'USD', minimumFractionDigits: 0,
                }).format(commissions.thisMonth.onlineRevenue)}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {locale === 'en' ? 'Orders paid online' : 'Pedidos pagados en línea'}
              </p>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-4 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                <Check className="w-4 h-4 text-emerald-600" />
              </div>
              <div>
                <p className="text-sm font-semibold text-emerald-800">
                  {locale === 'en' ? '0% MENIUS commission' : '0% de comisión de MENIUS'}
                </p>
                <p className="text-xs text-emerald-600">
                  {locale === 'en' ? "MENIUS charges nothing per order. Your payment processor's fee is paid by your restaurant." : 'MENIUS no cobra nada por pedido. La tarifa de tu procesador de pagos la paga tu restaurante.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Usage meters ─── */}
      {sub && usage && (
        <div className="rounded-2xl border border-gray-200 bg-white p-6 mb-6">
          <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-5">
            {t.billing_currentUsage}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <UsageMeter
              label={t.billing_productsLabel}
              icon={Package}
              value={usage.products}
              limit={planLimits.maxProducts}
              unlimitedLabel={t.billing_unlimited}
            />
            <UsageMeter
              label={t.billing_tablesLabel}
              icon={LayoutGrid}
              value={usage.tables}
              limit={planLimits.maxTables}
              unlimitedLabel={t.billing_unlimited}
            />
          </div>
        </div>
      )}

      {/* ─── Invoices ─── */}
      {invoices.length > 0 && (
        <div className="rounded-2xl border border-gray-200 bg-white mb-6 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">
              {t.billing_paymentHistory}
            </h3>
            {sub?.stripe_subscription_id && (
              <button
                onClick={() => handlePortal()}
                disabled={actionLoading !== null}
                className="text-sm text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-1 transition-colors"
              >
                {t.billing_viewAll}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="divide-y divide-gray-50">
            {invoices.slice(0, 5).map((inv) => {
              const st = INV_STATUS[inv.status ?? ''] ?? INV_STATUS.draft;
              return (
                <div key={inv.id} className="px-4 sm:px-6 py-3.5 flex items-center gap-3 hover:bg-gray-50/50 transition-colors">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {inv.number || t.billing_invoice}
                    </p>
                    <div className="flex items-center gap-2 flex-wrap mt-0.5">
                      <p className="text-xs text-gray-400">{formatDate(inv.created, locale)}</p>
                      <span className="hidden sm:inline text-gray-300">·</span>
                      <span className="sm:hidden text-sm font-semibold text-gray-900 tabular-nums">
                        {formatCurrency(inv.amount_paid, inv.currency, locale)}
                      </span>
                      <span className={cn(
                        'sm:hidden inline-flex px-2 py-0.5 rounded-full text-xs font-medium border',
                        st.cls,
                      )}>
                        {st.label}
                      </span>
                    </div>
                  </div>
                  <span className="hidden sm:inline text-sm font-semibold text-gray-900 tabular-nums">
                    {formatCurrency(inv.amount_paid, inv.currency, locale)}
                  </span>
                  <span className={cn(
                    'hidden sm:inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border',
                    st.cls,
                  )}>
                    {st.label}
                  </span>
                  {(inv.invoice_pdf || inv.hosted_invoice_url) && (
                    <a
                      href={(inv.status === 'paid' && inv.hosted_invoice_url) || inv.invoice_pdf || inv.hosted_invoice_url || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
                      title={inv.status === 'paid' && inv.hosted_invoice_url ? t.billing_viewReceipt : t.billing_downloadPdf}
                      aria-label={inv.status === 'paid' && inv.hosted_invoice_url ? t.billing_viewReceipt : t.billing_downloadPdf}
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── Change plan section ─── */}
      <div className="mt-10 mb-8">
        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold text-gray-900 tracking-tight">
            {isFreePlan ? t.billing_upgradeHeading : t.billing_upgradeTitle}
          </h2>
          <p className="text-gray-500 mt-2 max-w-lg mx-auto">
            {isFreePlan ? t.billing_upgradeHeadingDesc : t.billing_upgradeDesc}
          </p>
        </div>
        <PricingTable
          onSelect={handlePlanSelect}
          regionPrice={pricing}
          currentPlan={isFreePlan ? 'free' : (resolvedId ?? undefined)}
          loading={actionLoading}
          // Con un plan pago o en prueba, "Bajar a gratuito" era un botón muerto:
          // al terminar la prueba (o al cancelar) la cuenta pasa sola a Free.
          hideFree={!isFreePlan}
          // Solo en prueba la tabla comparte el periodo con el botón de arriba; en los
          // demás casos arranca en anual como siempre.
          interval={isTrialing && !isTrialSubscribed ? chosenInterval : undefined}
          onIntervalChange={setChosenInterval}
          currentIsTrial={isTrialing && !isTrialSubscribed}
        />
      </div>

      {/* ─── Cancel subscription confirmation modal ─── */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs" onClick={() => setShowCancelModal(false)}>
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => setShowCancelModal(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-red-50 mb-4">
              <AlertTriangle className="w-6 h-6 text-red-500" />
            </div>

            <h3 className="text-lg font-bold text-gray-900 mb-2">
              {locale === 'en' ? 'Cancel subscription?' : '¿Cancelar suscripción?'}
            </h3>

            <div className="space-y-3 mb-6">
              {/* Lo primero: si se le cobra o no. En prueba, nada. */}
              <p className="text-sm text-gray-700 leading-relaxed font-medium">
                {isTrialSubscribed
                  ? (locale === 'en'
                    ? `You won't be charged anything. Your ${planInfo?.name} trial continues${trialEndLabel ? ` until ${trialEndLabel}` : ''}, then your account moves to the Free plan.`
                    : `No se te cobrará nada. Tu prueba de ${planInfo?.name} sigue${trialEndLabel ? ` hasta el ${trialEndLabel}` : ''} y después tu cuenta pasa al plan Free.`)
                  : (locale === 'en'
                    ? `There will be no more charges. You keep ${planInfo?.name}${periodEnd ? ` until ${periodEnd}` : ''}, then your account moves to the Free plan.`
                    : `No habrá más cobros. Tienes ${planInfo?.name}${periodEnd ? ` hasta el ${periodEnd}` : ''} y después tu cuenta pasa al plan Free.`)}
              </p>
              <div className="rounded-xl bg-amber-50 border border-amber-100 p-3 space-y-1.5 text-xs text-amber-800">
                <p className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                  {locale === 'en' ? 'On Free, online card payments turn off' : 'En Free se apagan los pagos online con tarjeta'}
                </p>
                <p className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                  {locale === 'en' ? 'Pro features stop working' : 'Las funciones Pro dejan de funcionar'}
                </p>
              </div>
              <p className="flex items-start gap-1.5 text-xs text-gray-600">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-px text-emerald-600" />
                {locale === 'en' ? 'You can subscribe again any time.' : 'Puedes volver a suscribirte cuando quieras.'}
              </p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowCancelModal(false)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {locale === 'en' ? 'Keep plan' : 'Mantener plan'}
              </button>
              <button
                onClick={() => { setShowCancelModal(false); handlePortal('cancel'); }}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors"
              >
                {locale === 'en' ? 'Yes, cancel' : 'Sí, cancelar'}
              </button>
            </div>
            {/* Stripe guarda la tarjeta y hace la cancelación: se confirma allá. */}
            <p className="mt-3 text-center text-xs text-gray-400">
              {locale === 'en' ? 'Stripe opens so you can confirm.' : 'Se abre Stripe para que confirmes.'}
            </p>
          </div>
        </div>
      )}

    </div>
  );
}
