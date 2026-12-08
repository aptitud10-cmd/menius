'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Users, CheckCircle } from 'lucide-react';
import { getTranslations } from '@/lib/translations';
import {
  DEFAULT_RESERVATION_CONFIG,
  RESERVATION_DAY_KEYS,
  availableSlotsFor,
  dayKeyOf,
  partySizeOptions,
  restaurantToday,
  type ReservationConfig,
  type ReservationDayKey,
} from '@/lib/reservations/booking';

interface ReservationWidgetProps {
  restaurantId: string;
  locale?: string;
}

/** Lo que devuelve GET /api/reservations. */
interface PublicReservationConfig extends ReservationConfig {
  enabled: boolean;
  timezone: string;
}

function isDayKeyList(v: unknown): v is ReservationDayKey[] {
  return Array.isArray(v) && v.every((d) => (RESERVATION_DAY_KEYS as readonly string[]).includes(d));
}

function parseConfig(raw: unknown): PublicReservationConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.timezone !== 'string' ||
    typeof r.openTime !== 'string' ||
    typeof r.closeTime !== 'string' ||
    typeof r.slotMinutes !== 'number' ||
    typeof r.maxPartySize !== 'number' ||
    !isDayKeyList(r.openDays)
  ) return null;
  return {
    enabled: r.enabled === true,
    timezone: r.timezone,
    openTime: r.openTime,
    closeTime: r.closeTime,
    slotMinutes: r.slotMinutes,
    maxPartySize: r.maxPartySize,
    openDays: r.openDays,
  };
}

function format12h(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

export function ReservationWidget({ restaurantId, locale = 'es' }: ReservationWidgetProps) {
  const t = getTranslations(locale);
  const en = locale === 'en';

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [pickedPartySize, setPartySize] = useState(2);
  const [date, setDate] = useState('');
  const [pickedTime, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  // Configuración real del restaurante (horarios, días, máximo de personas y
  // su zona horaria). Mientras no llega, el formulario no ofrece horarios.
  const [config, setConfig] = useState<PublicReservationConfig | null>(null);
  const [today, setToday] = useState('');
  // El reloj avanza: los horarios de hoy que ya pasaron se van escondiendo.
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    const browserTz = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      } catch {
        return 'UTC';
      }
    })();
    fetch(`/api/reservations?restaurant_id=${encodeURIComponent(restaurantId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((raw: unknown) => parseConfig(raw))
      .catch(() => null)
      .then((cfg) => {
        if (cancelled) return;
        // Si falla la consulta, valores por defecto: la API valida igual al enviar.
        const resolved = cfg ?? { ...DEFAULT_RESERVATION_CONFIG, enabled: true, timezone: browserTz };
        setConfig(resolved);
        setToday(restaurantToday(resolved.timezone));
        setNow(new Date());
      });
    return () => { cancelled = true; };
  }, [restaurantId]);

  useEffect(() => {
    if (!config) return;
    const id = setInterval(() => {
      setNow(new Date());
      setToday(restaurantToday(config.timezone));
    }, 60_000);
    return () => clearInterval(id);
  }, [config]);

  const partyOptions = useMemo(
    () => partySizeOptions(config?.maxPartySize ?? DEFAULT_RESERVATION_CONFIG.maxPartySize),
    [config?.maxPartySize],
  );

  const dayClosed = !!(config && date && !config.openDays.includes(dayKeyOf(date)));

  const slots = useMemo(() => {
    if (!config || !date || !now || dayClosed) return [];
    return availableSlotsFor(date, config, config.timezone, now);
  }, [config, date, now, dayClosed]);

  // Un horario elegido que dejó de existir (otro día, ya pasó) cuenta como sin elegir,
  // y el grupo nunca pasa del máximo del restaurante.
  const time = slots.includes(pickedTime) ? pickedTime : '';
  const partySize = Math.min(pickedPartySize, partyOptions.length);

  const hasContact = phone.trim() !== '' || email.trim() !== '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !date || !time) return;
    if (!hasContact) {
      setError(en
        ? 'Leave a phone number or email so the restaurant can confirm.'
        : 'Deja un teléfono o un correo para que el restaurante pueda confirmarte.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurant_id: restaurantId,
          customer_name: name.trim(),
          customer_phone: phone.trim() || undefined,
          customer_email: email.trim() || undefined,
          party_size: partySize,
          reserved_date: date,
          reserved_time: time,
          notes: notes.trim() || undefined,
          locale,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      const apiError = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : '';
      if (!res.ok || apiError) {
        // La API ya responde en el idioma del menú; si no hay texto, uno genérico.
        setError(apiError || (en ? 'We could not save your reservation. Please try again.' : 'No pudimos guardar tu reservación. Intenta de nuevo.'));
      } else {
        setDone(true);
      }
    } catch {
      setError(t.reservationConnectionError);
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <section className="mt-8 mb-6">
        <div className="bg-[#e6faf7] border border-[#b3efe6] rounded-2xl p-6 text-center">
          <CheckCircle className="w-10 h-10 text-[#047a65] mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#047a65]">
            {t.reservationSubmitted}
          </h3>
          <p className="text-sm text-[#047a65] mt-1">
            {t.reservationConfirmDesc}
          </p>
        </div>
      </section>
    );
  }

  // El dueño la apagó después de que se cacheara el menú: no se ofrece el formulario.
  if (config && !config.enabled) return null;

  const timeHint = !date
    ? null
    : dayClosed
      ? (en ? 'No reservations this day. Choose another date.' : 'Ese día no se reciben reservaciones. Elige otra fecha.')
      : config && now && slots.length === 0
        ? (en ? 'No times left this day. Choose another date.' : 'Ya no quedan horarios ese día. Elige otra fecha.')
        : null;

  return (
    <section className="mt-8 mb-6">
      <h3 className="text-base font-bold text-gray-900 mb-3 flex items-center gap-2">
        <CalendarDays className="w-4 h-4 text-[#047a65]" />
        {t.reserveTable}
      </h3>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4">
        {/* Name */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">
            {t.labelName}
          </label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            required
            placeholder={t.labelNamePlaceholder}
            className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 text-base text-gray-900 placeholder-gray-400 focus:outline-hidden focus:border-gray-900 transition-colors"
          />
        </div>

        {/* Party size + date + time */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-gray-600 mb-1.5">
              <Users className="w-3.5 h-3.5" />
              {t.labelGuests}
            </label>
            <select
              value={partySize}
              onChange={e => setPartySize(Number(e.target.value))}
              className="w-full px-3 py-3 rounded-xl border-2 border-gray-200 text-base text-gray-900 focus:outline-hidden focus:border-gray-900 bg-white"
            >
              {partyOptions.map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-1">
            <label className="flex items-center gap-1 text-xs font-semibold text-gray-600 mb-1.5">
              <CalendarDays className="w-3.5 h-3.5" />
              {t.labelDate}
            </label>
            <input
              type="date"
              value={date}
              min={today || undefined}
              onChange={e => setDate(e.target.value)}
              required
              className="w-full px-3 py-3 rounded-xl border-2 border-gray-200 text-base text-gray-900 focus:outline-hidden focus:border-gray-900"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold text-gray-600 mb-1.5">
              <Clock className="w-3.5 h-3.5" />
              {t.labelTime}
            </label>
            <select
              value={time}
              onChange={e => setTime(e.target.value)}
              required
              disabled={!date || slots.length === 0}
              className="w-full px-3 py-3 rounded-xl border-2 border-gray-200 text-base text-gray-900 focus:outline-hidden focus:border-gray-900 bg-white disabled:bg-gray-50 disabled:text-gray-400"
            >
              <option value="">{t.labelTimeSelect}</option>
              {slots.map(val => (
                <option key={val} value={val}>{format12h(val)}</option>
              ))}
            </select>
          </div>
        </div>

        {timeHint && (
          <p className="text-sm text-amber-700 bg-amber-50 px-3 py-2 rounded-lg">{timeHint}</p>
        )}

        {/* Phone + Email */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">
              {t.labelPhone}
            </label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="+1 555 000 0000"
              className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 text-base text-gray-900 placeholder-gray-400 focus:outline-hidden focus:border-gray-900 transition-colors"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">
              {t.labelEmail}
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder={en ? 'you@example.com' : 'correo@ejemplo.com'}
              className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 text-base text-gray-900 placeholder-gray-400 focus:outline-hidden focus:border-gray-900 transition-colors"
            />
          </div>
        </div>
        <p className="-mt-2 text-xs text-gray-500">
          {en
            ? 'Phone or email, so the restaurant can confirm. With an email you also get the confirmation in your inbox.'
            : 'Teléfono o correo, para que el restaurante pueda confirmarte. Con correo te llega también la confirmación.'}
        </p>

        {/* Notes */}
        <div>
          <label className="block text-xs font-semibold text-gray-600 mb-1.5">
            {t.labelNotes}
          </label>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder={t.labelNotesPlaceholder}
            rows={2}
            className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 text-base text-gray-900 placeholder-gray-400 focus:outline-hidden focus:border-gray-900 transition-colors resize-none"
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading || !name.trim() || !date || !time}
          className="w-full py-3.5 rounded-xl bg-gray-900 text-white font-semibold text-sm hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? t.reservationSubmitting : t.reservationBookTable}
        </button>
      </form>
    </section>
  );
}
