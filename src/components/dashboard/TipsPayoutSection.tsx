'use client';

/**
 * Equipo > Propinas de tus repartidores (tanda 3 de propinas, 2026-12-13).
 * Registro, no deuda: la caja le paga la propina al repartidor cuando vuelve
 * con el recibo (Pedro, 2026-12-13). Sirve para el contador (W-2), con CSV. Los datos los calcula /api/tenant/reports/tips.
 */
import { useCallback, useEffect, useState } from 'react';
import { Download, HandCoins, Loader2 } from 'lucide-react';
import { cn, formatPrice } from '@/lib/utils';

interface Line {
  driverId: string | null;
  name: string;
  deliveries: number;
  cardTips: number;
  tippedDeliveries: number;
  cashCollected: number;
}

interface ReportResponse {
  startDate: string;
  endDate: string;
  currency: string;
  drivers: Line[];
  unassigned: Line | null;
  team: { orders: number; tips: number };
  totals: { driverTips: number; teamTips: number; all: number };
  truncated: boolean;
}

type Preset = 'this_week' | 'last_week' | 'custom';

/** YYYY-MM-DD en la hora del teléfono / computadora del dueño. */
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Semanas de lunes a domingo (offset 0 = esta, hasta hoy; -1 = la pasada, completa). */
function weekRange(offset: 0 | -1): { start: string; end: string } {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) + offset * 7);
  if (offset === 0) return { start: ymd(monday), end: ymd(today) };
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { start: ymd(monday), end: ymd(sunday) };
}

/** "7 dic – 13 dic 2026" a partir de YYYY-MM-DD, sin pasar por la zona horaria. */
function rangeLabel(start: string, end: string, en: boolean): string {
  const fmt = (d: string, year: boolean) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString(en ? 'en-US' : 'es', {
      day: 'numeric',
      month: 'short',
      ...(year ? { year: 'numeric' } : {}),
      timeZone: 'UTC',
    });
  return start === end ? fmt(end, true) : `${fmt(start, start.slice(0, 4) !== end.slice(0, 4))} – ${fmt(end, true)}`;
}

export function TipsPayoutSection({ locale }: { locale: string }) {
  const en = locale === 'en';
  const [preset, setPreset] = useState<Preset>('last_week');
  const [range, setRange] = useState(() => weekRange(-1));
  const [data, setData] = useState<ReportResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'invalid'>('loading');

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(range.start) && /^\d{4}-\d{2}-\d{2}$/.test(range.end) && range.start <= range.end;
  const query = `start=${range.start}&end=${range.end}`;

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const res = await fetch(`/api/tenant/reports/tips?${query}`);
      if (res.status === 400) {
        setStatus('invalid');
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setData((await res.json()) as ReportResponse);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [query]);

  useEffect(() => {
    if (valid) void load();
    else setStatus('invalid');
  }, [valid, load]);

  const choose = (p: Preset) => {
    setPreset(p);
    if (p === 'this_week') setRange(weekRange(0));
    if (p === 'last_week') setRange(weekRange(-1));
  };

  const money = (n: number) => formatPrice(n, data?.currency ?? 'USD');
  const presets: { key: Preset; label: string }[] = [
    { key: 'last_week', label: en ? 'Last week' : 'Semana pasada' },
    { key: 'this_week', label: en ? 'This week' : 'Esta semana' },
    { key: 'custom', label: en ? 'Other dates' : 'Otras fechas' },
  ];

  const rows: (Line & { kind: 'driver' | 'unassigned' })[] = data
    ? [
        ...data.drivers.map((d) => ({ ...d, kind: 'driver' as const })),
        ...(data.unassigned ? [{ ...data.unassigned, kind: 'unassigned' as const }] : []),
      ]
    : [];
  const empty = data && rows.length === 0 && data.team.orders === 0;

  return (
    <section aria-labelledby="tips-payout-title" className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <HandCoins className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 id="tips-payout-title" className="text-base font-bold text-gray-900">
              {en ? "Your drivers' tips" : 'Propinas de tus repartidores'}
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              {en
                ? 'What each one earned in card tips. Your register pays the driver when they come back with the receipt; here you keep the total for your accountant.'
                : 'Lo que ganó cada uno en propinas con tarjeta. Tu caja se la paga al repartidor cuando vuelve con el recibo; aquí queda el total para tu contador.'}
            </p>
          </div>
        </div>
        <a
          href={valid ? `/api/tenant/reports/tips?${query}&format=csv&lang=${en ? 'en' : 'es'}` : undefined}
          aria-disabled={!valid}
          className={cn(
            'flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold border transition shrink-0',
            valid ? 'border-gray-200 text-gray-800 hover:bg-gray-50' : 'border-gray-100 text-gray-300 pointer-events-none',
          )}
        >
          <Download className="w-4 h-4" />
          {en ? 'Download CSV' : 'Descargar CSV'}
        </a>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label={en ? 'Dates' : 'Fechas'}>
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => choose(p.key)}
            aria-pressed={preset === p.key}
            className={cn(
              'px-3 py-1.5 rounded-lg text-sm font-medium border transition',
              preset === p.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {valid && preset !== 'custom' && (
        <p className="mt-2 text-xs text-gray-500">{rangeLabel(range.start, range.end, en)}</p>
      )}

      {preset === 'custom' && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-xs text-gray-500">
            {en ? 'From' : 'Desde'}
            <input
              type="date"
              value={range.start}
              max={range.end || undefined}
              onChange={(e) => setRange((r) => ({ ...r, start: e.target.value }))}
              className="mt-1 block px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-900"
            />
          </label>
          <label className="text-xs text-gray-500">
            {en ? 'To' : 'Hasta'}
            <input
              type="date"
              value={range.end}
              min={range.start || undefined}
              onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))}
              className="mt-1 block px-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-900"
            />
          </label>
        </div>
      )}

      <div className="mt-4">
        {status === 'loading' && (
          <div className="flex items-center gap-2 py-6 text-sm text-gray-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            {en ? 'Loading…' : 'Cargando…'}
          </div>
        )}
        {status === 'invalid' && (
          <p className="py-4 text-sm text-red-600">
            {en ? 'Pick a start date before the end date, up to 93 days.' : 'Elige una fecha de inicio anterior a la final, de hasta 93 días.'}
          </p>
        )}
        {status === 'error' && (
          <p className="py-4 text-sm text-red-600">
            {en ? 'Could not load the tips. Try again.' : 'No se pudieron cargar las propinas. Intenta de nuevo.'}
          </p>
        )}
        {status === 'ready' && data && empty && (
          <p className="py-4 text-sm text-gray-500">
            {en ? 'No card tips or deliveries in these dates.' : 'No hay propinas con tarjeta ni entregas en estas fechas.'}
          </p>
        )}
        {status === 'ready' && data && !empty && (
          <ul className="divide-y divide-gray-100 border-y border-gray-100">
            {rows.map((r) => (
              <li key={r.driverId ?? 'unassigned'} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className={cn('text-sm font-medium truncate', r.kind === 'unassigned' ? 'text-gray-500' : 'text-gray-900')}>
                    {r.kind === 'unassigned' ? (en ? 'Delivery with no driver assigned' : 'Delivery sin repartidor asignado') : r.name}
                  </p>
                  <p className="text-xs text-gray-500">
                    {en
                      ? `${r.deliveries} ${r.deliveries === 1 ? 'delivery' : 'deliveries'} · ${r.tippedDeliveries} with tip`
                      : `${r.deliveries} ${r.deliveries === 1 ? 'entrega' : 'entregas'} · ${r.tippedDeliveries} con propina`}
                    {r.cashCollected > 0 && (en ? ` · ${money(r.cashCollected)} cash collected` : ` · ${money(r.cashCollected)} cobrado en efectivo`)}
                  </p>
                </div>
                <p className="text-sm font-semibold text-gray-900 tabular-nums shrink-0">{money(r.cardTips)}</p>
              </li>
            ))}
            {data.team.orders > 0 && (
              <li className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">{en ? 'Team (pickup and dine-in)' : 'Equipo (para recoger y en local)'}</p>
                  <p className="text-xs text-gray-500">
                    {en
                      ? `${data.team.orders} ${data.team.orders === 1 ? 'order' : 'orders'} with tip · you split it among the team`
                      : `${data.team.orders} ${data.team.orders === 1 ? 'pedido' : 'pedidos'} con propina · tú la repartes en el equipo`}
                  </p>
                </div>
                <p className="text-sm font-semibold text-gray-900 tabular-nums shrink-0">{money(data.team.tips)}</p>
              </li>
            )}
            <li className="flex items-center justify-between gap-3 py-3">
              <p className="text-sm font-bold text-gray-900">{en ? 'Total tips' : 'Total de propinas'}</p>
              <p className="text-base font-bold text-gray-900 tabular-nums">{money(data.totals.all)}</p>
            </li>
          </ul>
        )}
        {status === 'ready' && data?.truncated && (
          <p className="mt-2 text-xs text-amber-700">
            {en ? 'Too many orders in these dates: pick a shorter period.' : 'Demasiados pedidos en estas fechas: elige un período más corto.'}
          </p>
        )}
      </div>

      <p className="mt-4 text-xs text-gray-500">
        {en
          ? 'Only card tips appear here. Cash tips go straight to the driver; your employees report them to you. On the W-2, tips go in box 12 with code TP.'
          : 'Aquí solo salen las propinas con tarjeta. Las de efectivo van directo al repartidor; tus empleados te las reportan. En el W-2 las propinas van en la casilla 12 con el código TP.'}
      </p>
    </section>
  );
}
