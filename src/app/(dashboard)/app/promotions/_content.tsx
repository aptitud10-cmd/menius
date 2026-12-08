'use client';

import { useState, useEffect, useCallback } from 'react';
import { Ticket, Plus, Trash2, ToggleLeft, ToggleRight, Loader2 } from 'lucide-react';
import { useToast } from '@/components/dashboard/DashToast';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { formatPrice } from '@/lib/utils';

interface Promotion {
  id: string;
  code: string;
  description: string;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  min_order: number;
  max_uses: number | null;
  current_uses: number;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}

export default function PromotionsContent({ currency, timezone }: { currency: string; timezone: string }) {
  const { t, locale } = useDashboardLocale();
  const toast = useToast();
  const [promos, setPromos] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [discountValue, setDiscountValue] = useState('');
  const [minOrder, setMinOrder] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');

  const fetchPromos = useCallback(async () => {
    setLoading(true);
    const res = await fetch('/api/tenant/promotions');
    const data = await res.json();
    setPromos(data.promotions ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchPromos(); }, [fetchPromos]);

  const resetForm = () => {
    setCode(''); setDescription(''); setDiscountType('percentage');
    setDiscountValue(''); setMinOrder(''); setMaxUses(''); setExpiresAt('');
    setShowForm(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/tenant/promotions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code, description, discount_type: discountType,
          discount_value: Number(discountValue),
          min_order: minOrder ? Number(minOrder) : 0,
          // Vacío = sin límite (NULL en la base).
          max_uses: maxUses ? Number(maxUses) : null,
          // Hora de reloj del restaurante; la API la pasa a UTC con su zona.
          expires_at: expiresAt || null,
        }),
      });
      if (res.ok) { resetForm(); fetchPromos(); }
      else {
        const d: { code?: string } = await res.json().catch(() => ({}));
        toast.error(promoErrorText(d.code));
      }
    } catch {
      toast.error(t.promo_errorSaving);
    } finally {
      setSaving(false);
    }
  };

  // Errores de validación en el idioma del dueño (la API manda un código, no el texto de zod).
  const promoErrorText = (errCode: string | undefined): string => {
    switch (errCode) {
      case 'invalid_code': return t.promo_errCode;
      case 'invalid_discount_value': return t.promo_errValue;
      case 'percent_over_100': return t.promo_errPercentMax;
      case 'invalid_min_order': return t.promo_errMinOrder;
      case 'invalid_max_uses': return t.promo_errMaxUses;
      case 'invalid_expires_at': return t.promo_errExpires;
      case 'expires_past': return t.promo_errExpiresPast;
      case 'code_taken': return t.promo_errCodeTaken;
      default: return t.promo_errorSaving;
    }
  };

  const money = (n: number) => formatPrice(Number(n), currency, locale);
  const expiresLabel = (iso: string) =>
    new Date(iso).toLocaleString(locale === 'en' ? 'en-US' : 'es-MX', {
      timeZone: timezone, dateStyle: 'medium', timeStyle: 'short',
    });

  const handleDelete = async (id: string) => {
    if (!confirm(t.promo_deleteConfirm)) return;
    await fetch('/api/tenant/promotions', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    fetchPromos();
  };

  const toggleActive = async (promo: Promotion) => {
    await fetch('/api/tenant/promotions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: promo.id, is_active: !promo.is_active }),
    });
    fetchPromos();
  };

  return (
    <div className="space-y-6">
      {/* flex-wrap: a 375 px el botón baja a su propia línea en vez de apretarse. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Ticket className="w-7 h-7 text-amber-500 shrink-0" />
          <h1 className="dash-heading">{t.promo_title}</h1>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700 transition shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {t.promo_newPromotion}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white border border-gray-200 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-500 mb-1">{t.promo_code}</label>
              <input
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder="BIENVENIDO20"
                required
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-900 uppercase"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">{t.promo_description}</label>
              <input
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="20% descuento en tu primer pedido"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">{t.promo_discountType}</label>
              <select
                value={discountType}
                onChange={e => setDiscountType(e.target.value as 'percentage' | 'fixed')}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-900"
              >
                <option value="percentage">{t.promo_percentage}</option>
                <option value="fixed">{t.promo_fixedAmount} ({currency})</option>
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">{t.promo_value}</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={discountValue}
                onChange={e => setDiscountValue(e.target.value)}
                placeholder={discountType === 'percentage' ? '20' : '5.00'}
                required
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">{t.promo_minOrder} ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={minOrder}
                onChange={e => setMinOrder(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">{t.promo_maxUses}</label>
              <input
                type="number"
                min="1"
                value={maxUses}
                onChange={e => setMaxUses(e.target.value)}
                placeholder={t.promo_unlimited}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-500 mb-1">{t.promo_expiresAt}</label>
              <input
                type="datetime-local"
                value={expiresAt}
                onChange={e => setExpiresAt(e.target.value)}
                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-900"
              />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-500 transition disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {t.promo_createPromotion}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 bg-gray-100 text-gray-500 rounded-lg hover:bg-gray-200 transition"
            >
              {t.promo_cancel}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
        </div>
      ) : promos.length === 0 ? (
        <div className="text-center py-20 text-gray-500">
          <Ticket className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p className="font-semibold text-gray-700">{t.promo_noPromos}</p>
          <p className="text-sm mt-1">{t.promo_noPromosDesc}</p>
          <button
            onClick={() => setShowForm(true)}
            className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            {t.promo_newPromotion ?? 'Nueva promoción'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {promos.map(p => (
            <div key={p.id} className={`flex items-center justify-between bg-white border rounded-xl p-4 transition ${p.is_active ? 'border-gray-200' : 'border-gray-200/50 opacity-60'}`}>
              <div className="flex items-center gap-4">
                <div className="bg-amber-500/10 text-amber-400 font-mono font-bold px-3 py-1 rounded-lg text-sm">
                  {p.code}
                </div>
                <div>
                  <div className="text-gray-900 font-medium">
                    {p.discount_type === 'percentage' ? `${p.discount_value}%` : money(p.discount_value)}
                    {' '}{t.promo_discount}
                  </div>
                  {p.description && <p className="text-sm text-gray-500">{p.description}</p>}
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500 mt-1">
                    {Number(p.min_order) > 0 && <span>{t.promo_minShort} {money(p.min_order)}</span>}
                    {p.max_uses ? <span>{t.promo_uses} {p.current_uses}/{p.max_uses}</span> : null}
                    {p.expires_at && <span>{t.promo_expires} {expiresLabel(p.expires_at)}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => toggleActive(p)} title={p.is_active ? t.promo_deactivate : t.promo_activate}>
                  {p.is_active
                    ? <ToggleRight className="w-6 h-6 text-green-500" />
                    : <ToggleLeft className="w-6 h-6 text-gray-500" />}
                </button>
                <button onClick={() => handleDelete(p.id)} className="text-gray-500 hover:text-red-400 transition">
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
