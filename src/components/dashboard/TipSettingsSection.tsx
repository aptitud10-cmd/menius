'use client';

import { useMemo, useState } from 'react';
import { HandCoins, Loader2 } from 'lucide-react';
import { cn, formatPrice } from '@/lib/utils';
import { tipOptions } from '@/lib/order-pricing';
import {
  resolveTipSettings,
  TIP_PERCENT_MAX,
  TIP_PERCENT_MIN,
  type TipChannel,
  type TipSettings,
} from '@/lib/tip-settings';

interface Props {
  /** restaurants.tip_settings tal cual (null = de fábrica). */
  initial: unknown;
  /** Tipos de pedido prendidos en el formulario de arriba: solo esos se muestran. */
  orderTypes: string[];
  currency: string;
  locale: string;
}

/** Lo que el dueño escribe en las casillas: texto, para poder borrar y reescribir. */
type Draft = Record<TipChannel, { enabled: boolean; percents: [string, string, string] }> & {
  full_to_staff: boolean;
};

const toDraft = (s: TipSettings): Draft => ({
  delivery: { enabled: s.delivery.enabled, percents: s.delivery.percents.map(String) as [string, string, string] },
  pickup: { enabled: s.pickup.enabled, percents: s.pickup.percents.map(String) as [string, string, string] },
  dine_in: { enabled: s.dine_in.enabled, percents: s.dine_in.percents.map(String) as [string, string, string] },
  full_to_staff: s.full_to_staff,
});

/** Los tres % válidos (enteros, 10–30, de menor a mayor) o null. */
function draftPercents(p: [string, string, string]): [number, number, number] | null {
  const n = p.map((v) => (/^\d{1,2}$/.test(v.trim()) ? Number(v.trim()) : NaN));
  if (n.some((v) => !Number.isInteger(v) || v < TIP_PERCENT_MIN || v > TIP_PERCENT_MAX)) return null;
  if (!(n[0] < n[1] && n[1] < n[2])) return null;
  return n as [number, number, number];
}

const EXAMPLE_ORDER = 30;

/** Dólares enteros como en el checkout: "$5", no "$5.00". */
const whole = (n: number, currency: string) => formatPrice(n, currency).replace(/[.,]00(?=\D*$)/, '');

export function TipSettingsSection({ initial, orderTypes, currency, locale }: Props) {
  const en = locale === 'en';
  const [draft, setDraft] = useState<Draft>(() => toDraft(resolveTipSettings(initial)));
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(toDraft(resolveTipSettings(initial))));
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error' | 'tablet'>('idle');

  const channels = useMemo(
    () =>
      ([
        { key: 'delivery', label: 'Delivery' },
        { key: 'pickup', label: en ? 'Pickup' : 'Para recoger' },
        { key: 'dine_in', label: en ? 'Dine-in' : 'En local' },
      ] as { key: TipChannel; label: string }[]).filter((c) => orderTypes.includes(c.key)),
    [orderTypes, en],
  );

  const invalid = channels.some((c) => draft[c.key].enabled && !draftPercents(draft[c.key].percents));
  const dirty = JSON.stringify(draft) !== savedJson;

  const setChannel = (key: TipChannel, patch: Partial<Draft[TipChannel]>) => {
    setDraft((d) => ({ ...d, [key]: { ...d[key], ...patch } }));
    setStatus('idle');
  };

  const save = async () => {
    // Un canal apagado o escondido guarda lo último válido (o lo de fábrica):
    // al volver a prenderlo, el dueño encuentra sus montos.
    const fallback = resolveTipSettings(initial);
    const body: TipSettings = {
      delivery: { enabled: draft.delivery.enabled, percents: draftPercents(draft.delivery.percents) ?? fallback.delivery.percents },
      pickup: { enabled: draft.pickup.enabled, percents: draftPercents(draft.pickup.percents) ?? fallback.pickup.percents },
      dine_in: { enabled: draft.dine_in.enabled, percents: draftPercents(draft.dine_in.percents) ?? fallback.dine_in.percents },
      full_to_staff: draft.full_to_staff,
    };
    setStatus('saving');
    try {
      const res = await fetch('/api/tenant/restaurant', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tip_settings: body }),
      });
      if (res.ok) {
        setSavedJson(JSON.stringify(draft));
        setStatus('saved');
        return;
      }
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setStatus(data?.error === 'OWNER_ONLY' ? 'tablet' : 'error');
    } catch {
      setStatus('error');
    }
  };

  return (
    <div id="tips" className="bg-white rounded-2xl border border-gray-200 p-5 scroll-mt-20">
      <div className="flex items-center gap-2 mb-1">
        <HandCoins className="w-4 h-4 text-emerald-600" />
        <h2 className="font-semibold text-sm text-gray-900">{en ? 'Tips' : 'Propinas'}</h2>
      </div>
      <p className="text-xs text-gray-500 mb-4">
        {en
          ? 'Customers are asked for a tip only when they pay by card. The tip has no tax, shows on its own line of the receipt and does not count as a sale in your reports.'
          : 'Se pide propina solo cuando el cliente paga con tarjeta. La propina no paga impuesto, va en su propia línea del recibo y no cuenta como venta en tus reportes.'}
      </p>

      <div className="divide-y divide-gray-100">
        {channels.map(({ key, label }) => {
          const c = draft[key];
          const percents = draftPercents(c.percents);
          const example = percents ? tipOptions(EXAMPLE_ORDER, key, percents) : null;
          return (
            <div key={key} className="py-3 first:pt-0">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{label}</p>
                  <p className="text-xs text-gray-500">
                    {c.enabled
                      ? key === 'delivery'
                        ? en ? 'The tip goes to the driver.' : 'La propina es del repartidor.'
                        : en ? 'The tip goes to your team.' : 'La propina es de tu equipo.'
                      : en ? 'No tip is asked.' : 'No se pide propina.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={c.enabled}
                  aria-label={(en ? 'Ask for a tip: ' : 'Pedir propina: ') + label}
                  onClick={() => setChannel(key, { enabled: !c.enabled })}
                  className={cn(
                    'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors',
                    c.enabled ? 'bg-emerald-600' : 'bg-gray-300',
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform',
                      c.enabled ? 'translate-x-6' : 'translate-x-1',
                    )}
                  />
                </button>
              </div>

              {c.enabled && (
                <div className="mt-3">
                  <div className="flex items-center gap-2">
                    {c.percents.map((v, i) => (
                      <label key={i} className="relative">
                        <span className="sr-only">
                          {(en ? 'Button ' : 'Botón ') + (i + 1) + ' (%)'}
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={v}
                          maxLength={2}
                          onChange={(e) => {
                            const next = [...c.percents] as [string, string, string];
                            next[i] = e.target.value.replace(/\D/g, '');
                            setChannel(key, { percents: next });
                          }}
                          className={cn(
                            'w-[72px] pl-3 pr-7 py-2 rounded-xl border text-sm text-gray-900 bg-white tabular-nums focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30',
                            percents ? 'border-gray-200' : 'border-red-300',
                          )}
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">%</span>
                      </label>
                    ))}
                  </div>
                  {example ? (
                    <p className="text-xs text-gray-500 mt-1.5">
                      {en ? `On a ${whole(EXAMPLE_ORDER, currency)} order the buttons are ` : `En un pedido de ${whole(EXAMPLE_ORDER, currency)} los botones son `}
                      <span className="font-medium text-gray-700 tabular-nums">
                        {example.map((o) => whole(o.amount, currency)).join(' · ')}
                      </span>
                      {key === 'delivery'
                        ? (en ? '. Never less than ' : '. Nunca menos de ') + [3, 4, 5].map((n) => whole(n, currency)).join(' / ') + '.'
                        : '.'}
                    </p>
                  ) : (
                    <p className="text-xs text-red-600 mt-1.5">
                      {en
                        ? `Three whole numbers from ${TIP_PERCENT_MIN} to ${TIP_PERCENT_MAX}, from lowest to highest.`
                        : `Tres números enteros del ${TIP_PERCENT_MIN} al ${TIP_PERCENT_MAX}, de menor a mayor.`}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <label className="mt-4 flex items-start gap-3 rounded-xl border border-gray-200 p-3 cursor-pointer">
        <input
          type="checkbox"
          checked={draft.full_to_staff}
          onChange={(e) => {
            setDraft((d) => ({ ...d, full_to_staff: e.target.checked }));
            setStatus('idle');
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
        />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-gray-900">
            {en ? 'I pay the card fee on tips' : 'Yo pago la comisión de tarjeta de la propina'}
          </span>
          <span className="block text-xs text-gray-500 mt-0.5">
            {en
              ? 'The checkout will say "100% of your tip goes to your driver". In New York you may take the card fee out of the tip; if you do, leave this off, or "100%" would not be true.'
              : 'El checkout dirá "100% of your tip goes to your driver". En Nueva York puedes descontar de la propina la parte de la comisión de tarjeta; si lo haces, deja esto apagado, porque "100%" no sería cierto.'}
          </span>
        </span>
      </label>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={!dirty || invalid || status === 'saving'}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50"
        >
          {status === 'saving' && <Loader2 className="w-4 h-4 animate-spin" />}
          {en ? 'Save tips' : 'Guardar propinas'}
        </button>
        <p className={cn('text-xs', status === 'saved' ? 'text-emerald-700' : 'text-red-600')} role="status">
          {status === 'saved' && (en ? 'Saved.' : 'Guardado.')}
          {status === 'error' && (en ? 'Could not save. Try again.' : 'No se pudo guardar. Intenta de nuevo.')}
          {status === 'tablet' &&
            (en
              ? 'Tips are changed from the owner’s phone or computer, not from the tablet.'
              : 'Las propinas se cambian desde el celular o la computadora del dueño, no desde la tablet.')}
        </p>
      </div>
    </div>
  );
}
