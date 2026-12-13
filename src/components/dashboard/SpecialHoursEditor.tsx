'use client';

import { Plus, Trash2 } from 'lucide-react';
import { crossesMidnight, inTimeZone, localDateKey, MAX_SPECIAL_DAYS, type SpecialHours } from '@/lib/orders/business-hours';

/**
 * Días especiales (feriados) dentro de Ajustes → Horario: cerrado, 24 h u otro
 * horario en una fecha puntual. Mandan sobre el horario de la semana en el menú,
 * el checkout y /api/orders (como "Holiday hours" de Uber Eats, 2026-12-12).
 */

export type SpecialRow = {
  date: string; // YYYY-MM-DD (fecha local del restaurante)
  mode: 'closed' | 'fullDay' | 'hours';
  open: string;
  close: string;
  label: string;
};

export function rowsFromSpecial(sp: SpecialHours | null | undefined): SpecialRow[] {
  return Object.entries(sp ?? {})
    .filter(([, v]) => !!v)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({
      date,
      mode: v!.closed ? 'closed' : v!.fullDay ? 'fullDay' : 'hours',
      open: v!.open ?? '09:00',
      close: v!.close ?? '17:00',
      label: v!.label ?? '',
    }));
}

/** Lo que viaja a /api/tenant/restaurant (null = sin días especiales). */
export function specialFromRows(rows: SpecialRow[]): SpecialHours | null {
  if (rows.length === 0) return null;
  const out: SpecialHours = {};
  for (const r of rows) {
    const label = r.label.trim() || undefined;
    out[r.date] = r.mode === 'closed' ? { closed: true, label }
      : r.mode === 'fullDay' ? { fullDay: true, label }
      : { open: r.open, close: r.close, label };
  }
  return out;
}

/** Error para mostrar antes de guardar, o null. */
export function specialRowsError(rows: SpecialRow[], en: boolean): string | null {
  const seen = new Set<string>();
  for (const r of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return en ? 'Pick a date for each special day.' : 'Elige la fecha de cada día especial.';
    if (seen.has(r.date)) return en ? `${r.date} is listed twice.` : `${r.date} está dos veces.`;
    seen.add(r.date);
    if (r.mode === 'hours' && r.open === r.close) {
      return en ? `${r.date}: opening and closing times are the same.` : `${r.date}: la hora de apertura y de cierre son iguales.`;
    }
  }
  return null;
}

type Holiday = { month: number; day: number; es: string; en: string };
const FIXED: Holiday[] = [
  { month: 12, day: 24, es: 'Nochebuena', en: 'Christmas Eve' },
  { month: 12, day: 25, es: 'Navidad', en: 'Christmas Day' },
  { month: 12, day: 31, es: 'Fin de año', en: "New Year's Eve" },
  { month: 1, day: 1, es: 'Año Nuevo', en: "New Year's Day" },
];

/** Cuarto jueves de noviembre. */
function thanksgiving(year: number): Date {
  const first = new Date(year, 10, 1);
  return new Date(year, 10, 1 + ((4 - first.getDay() + 7) % 7) + 21);
}

/** Próximos feriados en los siguientes 75 días, para agregarlos con un toque. */
function upcomingHolidays(today: Date, country: string, en: boolean): { date: string; label: string }[] {
  const out: { date: string; label: string }[] = [];
  const limit = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 75);
  for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
    const days: { d: Date; label: string }[] = FIXED.map((h) => ({ d: new Date(y, h.month - 1, h.day), label: en ? h.en : h.es }));
    if (country === 'US') days.push({ d: thanksgiving(y), label: en ? 'Thanksgiving' : 'Acción de Gracias' });
    for (const { d, label } of days) {
      if (d >= new Date(today.getFullYear(), today.getMonth(), today.getDate()) && d <= limit) out.push({ date: localDateKey(d), label });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const input = 'px-2.5 py-1.5 rounded-lg border border-gray-200 text-sm bg-gray-50 text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/30';

export function SpecialHoursEditor({ rows, onChange, timezone, country, locale }: {
  rows: SpecialRow[];
  onChange: (rows: SpecialRow[]) => void;
  timezone: string;
  country: string;
  locale: string;
}) {
  const en = locale === 'en';
  let today: Date;
  try { today = inTimeZone(new Date(), timezone || 'UTC'); } catch { today = new Date(); }
  const todayKey = localDateKey(today);
  const taken = new Set(rows.map((r) => r.date));
  const suggestions = upcomingHolidays(today, country, en).filter((h) => !taken.has(h.date));
  const full = rows.length >= MAX_SPECIAL_DAYS;

  const sorted = (next: SpecialRow[]) => [...next].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const add = (date: string, label: string) => onChange(sorted([...rows, { date, mode: 'closed', open: '09:00', close: '17:00', label }]));
  const update = (i: number, patch: Partial<SpecialRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => onChange(rows.filter((_, j) => j !== i));
  const nextFree = () => {
    for (let k = 1; k < 400; k++) {
      const key = localDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + k));
      if (!taken.has(key)) return key;
    }
    return todayKey;
  };
  const shortDate = (key: string) =>
    new Date(`${key}T12:00:00Z`).toLocaleDateString(en ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const weekday = (key: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(key)
      ? new Date(`${key}T12:00:00Z`).toLocaleDateString(en ? 'en-US' : 'es-MX', { weekday: 'long', timeZone: 'UTC' })
      : '';

  const modes: { v: SpecialRow['mode']; l: string }[] = [
    { v: 'closed', l: en ? 'Closed' : 'Cerrado' },
    { v: 'hours', l: en ? 'Other hours' : 'Otro horario' },
    { v: 'fullDay', l: en ? '24 h' : '24 h' },
  ];

  return (
    <div className="mt-5 pt-5 border-t border-gray-100">
      <h3 className="font-semibold text-sm text-gray-900">{en ? 'Holidays and special days' : 'Feriados y días especiales'}</h3>
      <p className="text-[11px] text-gray-500 mt-0.5 mb-3">
        {en
          ? 'On these dates the menu uses these hours instead of the weekly ones. Customers see them in the store info.'
          : 'Esas fechas, el menú usa este horario en vez del de la semana. Los clientes lo ven en la info de la tienda.'}
      </p>

      {rows.length > 0 && (
        <ul className="space-y-2.5 mb-3">
          {rows.map((r, i) => (
            <li key={`${r.date}-${i}`} className="rounded-xl border border-gray-200 p-3 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={r.date}
                  min={todayKey}
                  onChange={(e) => update(i, { date: e.target.value })}
                  aria-label={en ? 'Date' : 'Fecha'}
                  className={input}
                />
                <span className="text-xs text-gray-500 capitalize w-20">{weekday(r.date)}</span>
                <input
                  type="text"
                  value={r.label}
                  maxLength={40}
                  onChange={(e) => update(i, { label: e.target.value })}
                  placeholder={en ? 'Name (optional)' : 'Nombre (opcional)'}
                  aria-label={en ? 'Name' : 'Nombre'}
                  className={`${input} flex-1 min-w-[140px]`}
                />
                <button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label={en ? 'Remove' : 'Quitar'}
                  className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div role="radiogroup" aria-label={en ? 'Hours that day' : 'Horario ese día'} className="inline-flex p-0.5 rounded-lg bg-gray-100">
                  {modes.map((m) => (
                    <button
                      key={m.v}
                      type="button"
                      role="radio"
                      aria-checked={r.mode === m.v}
                      onClick={() => update(i, { mode: m.v })}
                      className={`text-xs font-medium px-2.5 py-1.5 rounded-md ${r.mode === m.v
                        ? m.v === 'closed' ? 'bg-white text-red-500 shadow-sm' : 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-500 hover:text-gray-700'}`}
                    >
                      {m.l}
                    </button>
                  ))}
                </div>
                {r.mode === 'hours' && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <input type="time" value={r.open} onChange={(e) => update(i, { open: e.target.value })} aria-label={en ? 'Opens' : 'Abre'} className={input} />
                    <span className="text-gray-500 text-sm">{en ? 'to' : 'a'}</span>
                    <input type="time" value={r.close} onChange={(e) => update(i, { close: e.target.value })} aria-label={en ? 'Closes' : 'Cierra'} className={input} />
                    {crossesMidnight(r.open, r.close) && (
                      <span className="basis-full text-[11px] text-gray-500">{en ? 'Closes the next day' : 'Cierra al día siguiente'}</span>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((h) => (
            <button
              key={h.date}
              type="button"
              onClick={() => add(h.date, h.label)}
              className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200"
            >
              <Plus className="w-3.5 h-3.5" /> {h.label} · {shortDate(h.date)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => add(nextFree(), '')}
            className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-gray-50 text-gray-700 hover:bg-gray-100 border border-gray-200"
          >
            <Plus className="w-3.5 h-3.5" /> {en ? 'Another day' : 'Otro día'}
          </button>
        </div>
      )}
    </div>
  );
}
