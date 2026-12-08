'use client';

import { useState, useCallback, useMemo } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase/browser';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { useToast } from '@/components/dashboard/DashToast';
import { cn } from '@/lib/utils';
import { addDaysToDateString } from '@/lib/date-utils';
import { revalidateReservationSettings } from '@/lib/actions/reservations';
import {
  MAX_PARTY_SIZE_LIMIT,
  RESERVATION_DAY_KEYS,
  SLOT_MINUTES_OPTIONS,
  buildTimeSlots,
  normalizeReservationConfig,
  timeToMinutes,
  toHHMM,
  type ReservationDayKey,
  type ReservationSettingsRow,
} from '@/lib/reservations/booking';
import { CalendarDays, Clock, Users, Phone, Mail, Check, X, AlertCircle, ChevronLeft, ChevronRight, Settings, List, Grid3X3, Bell, Loader2 } from 'lucide-react';

type ReservationStatus = 'pending' | 'confirmed' | 'cancelled' | 'no_show';

interface Reservation {
  id: string;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  party_size: number;
  reserved_date: string;
  reserved_time: string;
  notes?: string;
  status: ReservationStatus;
  created_at: string;
}

export interface ReservationSettings extends ReservationSettingsRow {
  reservations_enabled: boolean;
}

interface ReservationsManagerProps {
  restaurantId: string;
  initialReservations: Reservation[];
  settings: ReservationSettings;
  /** "Hoy" (YYYY-MM-DD) en la zona del restaurante, calculado en el servidor. */
  today: string;
}

const DAY_LABELS: Record<ReservationDayKey, { es: string; en: string }> = {
  sun: { es: 'Dom', en: 'Sun' },
  mon: { es: 'Lun', en: 'Mon' },
  tue: { es: 'Mar', en: 'Tue' },
  wed: { es: 'Mié', en: 'Wed' },
  thu: { es: 'Jue', en: 'Thu' },
  fri: { es: 'Vie', en: 'Fri' },
  sat: { es: 'Sáb', en: 'Sat' },
};

/** Lunes primero, como se lee la semana en el panel. */
const DAY_ORDER: ReservationDayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

interface SettingsForm {
  enabled: boolean;
  openDays: ReservationDayKey[];
  openTime: string;
  closeTime: string;
  slotMinutes: number;
  maxPartySize: string;
}

/** Mensaje de error del formulario de Ajustes, o null si se puede guardar. */
function settingsFormError(f: SettingsForm, isEs: boolean): string | null {
  const open = toHHMM(f.openTime);
  const close = toHHMM(f.closeTime);
  if (!open || !close) return isEs ? 'Elige la hora del primer y del último horario.' : 'Choose the first and last booking time.';
  if (timeToMinutes(close) <= timeToMinutes(open)) {
    return isEs ? 'El último horario tiene que ser después del primero.' : 'The last booking time must be after the first one.';
  }
  if (f.openDays.length === 0) return isEs ? 'Elige al menos un día.' : 'Choose at least one day.';
  const max = Number(f.maxPartySize);
  if (!Number.isInteger(max) || max < 1 || max > MAX_PARTY_SIZE_LIMIT) {
    return isEs ? `El máximo de personas va de 1 a ${MAX_PARTY_SIZE_LIMIT}.` : `Max guests must be between 1 and ${MAX_PARTY_SIZE_LIMIT}.`;
  }
  if (!Number.isInteger(f.slotMinutes) || f.slotMinutes < 5 || f.slotMinutes > 240) {
    return isEs ? 'Elige cada cuánto se ofrecen los horarios.' : 'Choose the time between slots.';
  }
  return null;
}

function formFromSettings(s: ReservationSettings): SettingsForm {
  const cfg = normalizeReservationConfig(s);
  return {
    enabled: s.reservations_enabled === true,
    openDays: cfg.openDays,
    openTime: cfg.openTime,
    closeTime: cfg.closeTime,
    slotMinutes: cfg.slotMinutes,
    maxPartySize: String(cfg.maxPartySize),
  };
}

const STATUS_CONFIG: Record<ReservationStatus, { label_es: string; label_en: string; color: string; bg: string }> = {
  pending:   { label_es: 'Pendiente',   label_en: 'Pending',   color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200' },
  confirmed: { label_es: 'Confirmada',  label_en: 'Confirmed', color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  cancelled: { label_es: 'Cancelada',   label_en: 'Cancelled', color: 'text-red-700',     bg: 'bg-red-50 border-red-200' },
  no_show:   { label_es: 'No asistió',  label_en: 'No-show',   color: 'text-gray-500',    bg: 'bg-gray-50 border-gray-200' },
};

function formatDate(dateStr: string, locale: string) {
  const date = new Date(dateStr + 'T12:00:00');
  return date.toLocaleDateString(locale === 'es' ? 'es-CO' : 'en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
  });
}

function formatTime(timeStr: string) {
  const [h, m] = timeStr.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function ReservationsManager({ restaurantId, initialReservations, settings, today }: ReservationsManagerProps) {
  const { locale } = useDashboardLocale();
  const isEs = locale === 'es';
  const supabase = getSupabaseBrowser();
  const { success: toastSuccess, error: toastError } = useToast();

  const [reservations, setReservations] = useState<Reservation[]>(initialReservations);
  const [updating, setUpdating] = useState<string | null>(null);
  const [sendingReminder, setSendingReminder] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [showSettings, setShowSettings] = useState(false);
  // Lo último guardado: "Cancelar" vuelve a esto.
  const [savedForm, setSavedForm] = useState<SettingsForm>(() => formFromSettings(settings));
  const [form, setForm] = useState<SettingsForm>(savedForm);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const todayReservations = reservations.filter(r => r.reserved_date === selectedDate);

  const pendingCount = reservations.filter(r => r.status === 'pending').length;
  const todayCount = reservations.filter(r => r.reserved_date === today && r.status !== 'cancelled').length;
  const weekEnd = addDaysToDateString(today, 7);
  const next7Count = reservations.filter(
    r => r.reserved_date >= today && r.reserved_date <= weekEnd && r.status !== 'cancelled',
  ).length;

  /** Email de confirmación o recordatorio. Devuelve si salió. */
  const sendNotification = useCallback(async (id: string, status: 'confirmed' | 'reminder'): Promise<boolean> => {
    try {
      const res = await fetch('/api/reservations/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reservationId: id, status, restaurantId }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }, [restaurantId]);

  const updateStatus = useCallback(async (id: string, status: ReservationStatus) => {
    setUpdating(id);
    const { error } = await supabase
      .from('reservations')
      .update({ status })
      .eq('id', id)
      .eq('restaurant_id', restaurantId);

    if (error) {
      toastError(isEs ? 'No se pudo actualizar la reservación' : 'Could not update the reservation');
      setUpdating(null);
      return;
    }
    setReservations(prev => prev.map(r => r.id === id ? { ...r, status } : r));

    // Al confirmar se avisa por email (es el único canal que manda la ruta).
    if (status === 'confirmed') {
      const reservation = reservations.find(r => r.id === id);
      if (reservation?.customer_email) {
        const sent = await sendNotification(id, 'confirmed');
        if (sent) {
          toastSuccess(isEs ? 'Confirmada. Le enviamos la confirmación por correo.' : 'Confirmed. We emailed the guest.');
        } else {
          toastError(isEs ? 'Confirmada, pero no se pudo enviar el correo al cliente.' : 'Confirmed, but the email to the guest could not be sent.');
        }
      }
    }
    setUpdating(null);
  }, [supabase, restaurantId, reservations, sendNotification, toastSuccess, toastError, isEs]);

  const sendReminder = useCallback(async (r: Reservation) => {
    if (!r.customer_email) return;
    setSendingReminder(r.id);
    const sent = await sendNotification(r.id, 'reminder');
    setSendingReminder(null);
    if (sent) {
      toastSuccess(isEs ? `Recordatorio enviado a ${r.customer_email}` : `Reminder sent to ${r.customer_email}`);
    } else {
      toastError(isEs ? 'No se pudo enviar el recordatorio. Intenta de nuevo.' : 'Could not send the reminder. Please try again.');
    }
  }, [sendNotification, toastSuccess, toastError, isEs]);

  const previewSlots = useMemo(() => {
    const open = toHHMM(form.openTime);
    const close = toHHMM(form.closeTime);
    if (!open || !close || timeToMinutes(close) <= timeToMinutes(open)) return [];
    return buildTimeSlots({ openTime: open, closeTime: close, slotMinutes: form.slotMinutes });
  }, [form.openTime, form.closeTime, form.slotMinutes]);

  const saveSettings = useCallback(async () => {
    const invalid = settingsFormError(form, isEs);
    if (invalid) {
      setSettingsError(invalid);
      return;
    }
    setSettingsError(null);
    setSavingSettings(true);
    const { data, error } = await supabase
      .from('restaurants')
      .update({
        reservations_enabled: form.enabled,
        reservation_open_days: RESERVATION_DAY_KEYS.filter(k => form.openDays.includes(k)),
        reservation_open_time: toHHMM(form.openTime),
        reservation_close_time: toHHMM(form.closeTime),
        reservation_slot_minutes: form.slotMinutes,
        reservation_max_party_size: Number(form.maxPartySize),
      })
      .eq('id', restaurantId)
      .select('id');
    setSavingSettings(false);

    // RLS que no deja escribir devuelve 0 filas sin error: también es un fallo.
    if (error || !data || data.length === 0) {
      const msg = isEs ? 'No se pudieron guardar los ajustes. Intenta de nuevo.' : 'Could not save the settings. Please try again.';
      setSettingsError(msg);
      toastError(msg);
      return;
    }
    // El menú público es ISR (5 min): refrescarlo para que el cambio se vea ya.
    // No bloquea ni falla el guardado (la acción no lanza).
    void revalidateReservationSettings().catch(() => {});
    setSavedForm(form);
    setShowSettings(false);
    toastSuccess(isEs ? 'Ajustes de reservaciones guardados' : 'Reservation settings saved');
  }, [supabase, restaurantId, form, isEs, toastSuccess, toastError]);

  const openSettings = () => {
    if (showSettings) {
      setShowSettings(false);
      return;
    }
    setForm(savedForm);
    setSettingsError(null);
    setShowSettings(true);
  };

  const cancelSettings = () => {
    setForm(savedForm);
    setSettingsError(null);
    setShowSettings(false);
  };

  const toggleDay = (key: ReservationDayKey) => {
    setForm(f => ({
      ...f,
      openDays: f.openDays.includes(key) ? f.openDays.filter(d => d !== key) : [...f.openDays, key],
    }));
  };

  const prevDay = () => setSelectedDate(d => addDaysToDateString(d, -1));
  const nextDay = () => setSelectedDate(d => addDaysToDateString(d, 1));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">
            {isEs ? 'Reservaciones' : 'Reservations'}
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {isEs ? 'Gestiona las mesas reservadas de tu restaurante' : 'Manage your restaurant table reservations'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex items-center bg-gray-100 rounded-lg p-0.5">
            <button
              onClick={() => setView('list')}
              className={cn('flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors', view === 'list' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-700')}
            >
              <List className="w-3.5 h-3.5" />
              {isEs ? 'Lista' : 'List'}
            </button>
            <button
              onClick={() => setView('calendar')}
              className={cn('flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors', view === 'calendar' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500 hover:text-gray-700')}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              {isEs ? 'Calendario' : 'Calendar'}
            </button>
          </div>
          <button
            onClick={openSettings}
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            <Settings className="w-4 h-4" />
            {isEs ? 'Ajustes' : 'Settings'}
          </button>
        </div>
      </div>

      {/* Settings panel */}
      {showSettings && (
        <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
          <h3 className="font-semibold text-gray-900">{isEs ? 'Configuración de Reservaciones' : 'Reservation Settings'}</h3>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-gray-900">{isEs ? 'Activar reservaciones' : 'Enable reservations'}</p>
              <p className="text-xs text-gray-500 mt-0.5">
                {isEs ? 'Los clientes podrán reservar mesa desde tu menú público' : 'Customers can book a table from your public menu'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.enabled}
              aria-label={isEs ? 'Activar reservaciones' : 'Enable reservations'}
              onClick={() => setForm(f => ({ ...f, enabled: !f.enabled }))}
              className={cn('relative w-11 h-6 shrink-0 rounded-full transition-colors', form.enabled ? 'bg-emerald-500' : 'bg-gray-200')}
            >
              <span className={cn('absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-sm transition-transform', form.enabled && 'translate-x-5')} />
            </button>
          </div>

          <div className={cn('space-y-4 border-t border-gray-100 pt-4', !form.enabled && 'opacity-60')}>
            <div>
              <p className="text-sm font-medium text-gray-900">{isEs ? 'Días que se aceptan reservas' : 'Days you take reservations'}</p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {DAY_ORDER.map(key => {
                  const on = form.openDays.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleDay(key)}
                      className={cn(
                        'min-w-[48px] px-3 py-2 rounded-lg text-xs font-semibold border transition-colors',
                        on ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-400',
                      )}
                    >
                      {isEs ? DAY_LABELS[key].es : DAY_LABELS[key].en}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-500 mt-1.5">
                {isEs
                  ? 'Los días que tu horario de atención marca como cerrados tampoco se ofrecen.'
                  : 'Days marked closed in your business hours are not offered either.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm font-medium text-gray-900">{isEs ? 'Primer horario' : 'First booking time'}</span>
                <input
                  type="time"
                  value={form.openTime}
                  onChange={e => setForm(f => ({ ...f, openTime: e.target.value }))}
                  className="mt-1.5 w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-hidden focus:border-gray-400"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-gray-900">{isEs ? 'Último horario' : 'Last booking time'}</span>
                <input
                  type="time"
                  value={form.closeTime}
                  onChange={e => setForm(f => ({ ...f, closeTime: e.target.value }))}
                  className="mt-1.5 w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-hidden focus:border-gray-400"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-gray-900">{isEs ? 'Un horario cada' : 'Time between slots'}</span>
                <select
                  value={form.slotMinutes}
                  onChange={e => setForm(f => ({ ...f, slotMinutes: Number(e.target.value) }))}
                  className="mt-1.5 w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-hidden focus:border-gray-400"
                >
                  {Array.from(new Set<number>([...SLOT_MINUTES_OPTIONS, form.slotMinutes])).sort((a, b) => a - b).map(m => (
                    <option key={m} value={m}>{m} min</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-gray-900">{isEs ? 'Máximo de personas por reserva' : 'Max guests per booking'}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_PARTY_SIZE_LIMIT}
                  value={form.maxPartySize}
                  onChange={e => setForm(f => ({ ...f, maxPartySize: e.target.value }))}
                  className="mt-1.5 w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-hidden focus:border-gray-400"
                />
              </label>
            </div>

            <div className="bg-gray-50 rounded-lg px-3 py-2.5">
              <p className="text-xs font-medium text-gray-600">
                {isEs ? 'Horarios que verá el cliente' : 'Times your guests will see'}
                {previewSlots.length > 0 && <span className="text-gray-400"> · {previewSlots.length}</span>}
              </p>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                {previewSlots.length === 0
                  ? '—'
                  : previewSlots.length <= 8
                    ? previewSlots.map(formatTime).join(' · ')
                    : `${previewSlots.slice(0, 4).map(formatTime).join(' · ')} … ${previewSlots.slice(-2).map(formatTime).join(' · ')}`}
              </p>
            </div>
          </div>

          {settingsError && (
            <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{settingsError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button onClick={cancelSettings} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900">
              {isEs ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              onClick={saveSettings}
              disabled={savingSettings}
              className="px-4 py-2 text-sm font-semibold bg-gray-900 text-white rounded-lg hover:bg-gray-800 disabled:opacity-50 transition-colors"
            >
              {savingSettings ? (isEs ? 'Guardando...' : 'Saving...') : (isEs ? 'Guardar' : 'Save')}
            </button>
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs text-gray-500 font-medium">{isEs ? 'Pendientes' : 'Pending'}</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{pendingCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs text-gray-500 font-medium">{isEs ? 'Hoy' : 'Today'}</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{todayCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-gray-500 font-medium">{isEs ? 'Próximas (7 días)' : 'Next 7 days'}</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{next7Count}</p>
        </div>
      </div>

      {/* ── CALENDAR VIEW ── */}
      {view === 'calendar' && (
        <CalendarGrid
          reservations={reservations}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          locale={locale}
          today={today}
        />
      )}

      {/* Date navigation */}
      <div className="flex items-center gap-3 bg-white rounded-xl border border-gray-200 px-4 py-3">
        <button onClick={prevDay} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
          <ChevronLeft className="w-4 h-4 text-gray-600" />
        </button>
        <div className="flex-1 text-center">
          <p className="text-sm font-semibold text-gray-900">
            {formatDate(selectedDate, locale)}
          </p>
          {selectedDate === today && (
            <p className="text-xs text-emerald-600 font-medium">{isEs ? 'Hoy' : 'Today'}</p>
          )}
        </div>
        <button onClick={nextDay} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
          <ChevronRight className="w-4 h-4 text-gray-600" />
        </button>
        <input
          type="date"
          value={selectedDate}
          onChange={e => setSelectedDate(e.target.value)}
          className="text-xs text-gray-500 border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-hidden focus:border-gray-400"
        />
      </div>

      {/* Reservations for selected date */}
      {todayReservations.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
          <CalendarDays className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-500">
            {isEs ? 'No hay reservaciones para este día' : 'No reservations for this day'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {todayReservations.map(r => {
            const cfg = STATUS_CONFIG[r.status];
            return (
              <div key={r.id} className="bg-white rounded-xl border border-gray-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-gray-900">{r.customer_name}</p>
                      <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border', cfg.bg, cfg.color)}>
                        {locale === 'es' ? cfg.label_es : cfg.label_en}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 mt-1.5 flex-wrap">
                      <span className="flex items-center gap-1 text-xs text-gray-500">
                        <Clock className="w-3.5 h-3.5" />
                        {formatTime(r.reserved_time)}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-gray-500">
                        <Users className="w-3.5 h-3.5" />
                        {r.party_size} {isEs ? 'personas' : 'guests'}
                      </span>
                      {r.customer_phone && (
                        <a href={`tel:${r.customer_phone}`} className="flex items-center gap-1 text-xs text-blue-600 hover:underline">
                          <Phone className="w-3.5 h-3.5" />
                          {r.customer_phone}
                        </a>
                      )}
                      {r.customer_email && (
                        <a href={`mailto:${r.customer_email}`} className="flex items-center gap-1 text-xs text-blue-600 hover:underline">
                          <Mail className="w-3.5 h-3.5" />
                          {r.customer_email}
                        </a>
                      )}
                    </div>
                    {r.notes && (
                      <p className="mt-1.5 text-xs text-gray-500 bg-gray-50 rounded-lg px-2 py-1">
                        📝 {r.notes}
                      </p>
                    )}
                  </div>
                  {r.status === 'pending' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => updateStatus(r.id, 'confirmed')}
                        disabled={updating === r.id}
                        className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isEs ? 'Confirmar' : 'Confirm'}
                      </button>
                      <button
                        onClick={() => updateStatus(r.id, 'cancelled')}
                        disabled={updating === r.id}
                        className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-600 border border-red-200 text-xs font-semibold rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        {isEs ? 'Rechazar' : 'Reject'}
                      </button>
                    </div>
                  )}
                  {r.status === 'confirmed' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* El recordatorio sale solo por email: sin email no hay campanita. */}
                      {r.customer_email && (
                        <button
                          onClick={() => sendReminder(r)}
                          disabled={sendingReminder === r.id}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors"
                          title={isEs ? 'Enviar recordatorio por correo' : 'Email a reminder'}
                          aria-label={isEs ? 'Enviar recordatorio por correo' : 'Email a reminder'}
                        >
                          {sendingReminder === r.id
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            : <Bell className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      <button
                        onClick={() => updateStatus(r.id, 'no_show')}
                        disabled={updating === r.id}
                        className="shrink-0 flex items-center gap-1 px-3 py-1.5 bg-gray-100 text-gray-600 text-xs font-medium rounded-lg hover:bg-gray-200 disabled:opacity-50 transition-colors"
                      >
                        <AlertCircle className="w-3.5 h-3.5" />
                        No-show
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* All upcoming (not today) */}
      {reservations.filter(r => r.reserved_date > selectedDate).length > 0 && (
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
            {isEs ? 'Próximas reservaciones' : 'Upcoming reservations'}
          </p>
          <div className="space-y-2">
            {reservations
              .filter(r => r.reserved_date > selectedDate && r.status !== 'cancelled')
              .slice(0, 10)
              .map(r => {
                const cfg = STATUS_CONFIG[r.status];
                return (
                  <div key={r.id} className="flex items-center gap-3 bg-white rounded-xl border border-gray-100 px-4 py-3">
                    <div className="text-center w-12 shrink-0">
                      <p className="text-[10px] text-gray-400 uppercase">{formatDate(r.reserved_date, locale).split(',')[0]}</p>
                      <p className="text-sm font-bold text-gray-900">{new Date(r.reserved_date + 'T12:00:00').getDate()}</p>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">{r.customer_name}</p>
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        <span>{formatTime(r.reserved_time)}</span>
                        <span>·</span>
                        <span>{r.party_size} {isEs ? 'pers.' : 'guests'}</span>
                      </div>
                    </div>
                    <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full border', cfg.bg, cfg.color)}>
                      {locale === 'es' ? cfg.label_es : cfg.label_en}
                    </span>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Calendar Grid component ─────────────────────────────────────────────────

function CalendarGrid({ reservations, selectedDate, onSelectDate, locale, today }: {
  reservations: Reservation[];
  selectedDate: string;
  onSelectDate: (d: string) => void;
  locale: string;
  today: string;
}) {
  const [calMonth, setCalMonth] = useState(() => {
    // Del texto YYYY-MM-DD: new Date('2026-12-01') es UTC y en América cae en noviembre.
    const [y, m] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, 1);
  });

  const days = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push(dateStr);
    }
    return cells;
  }, [calMonth]);

  const reservationsByDate = useMemo(() => {
    const map = new Map<string, Reservation[]>();
    for (const r of reservations) {
      if (!map.has(r.reserved_date)) map.set(r.reserved_date, []);
      map.get(r.reserved_date)!.push(r);
    }
    return map;
  }, [reservations]);

  const dayNames = locale === 'es'
    ? ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const monthLabel = calMonth.toLocaleDateString(locale === 'es' ? 'es-CO' : 'en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      {/* Month nav */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => setCalMonth(m => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
          className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
        >
          <ChevronLeft className="w-4 h-4 text-gray-600" />
        </button>
        <p className="text-sm font-bold text-gray-900 capitalize">{monthLabel}</p>
        <button
          onClick={() => setCalMonth(m => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
          className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
        >
          <ChevronRight className="w-4 h-4 text-gray-600" />
        </button>
      </div>

      {/* Day names */}
      <div className="grid grid-cols-7 mb-1">
        {dayNames.map(d => (
          <div key={d} className="text-center text-[10px] font-bold text-gray-400 py-1">{d}</div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((dateStr, i) => {
          if (!dateStr) return <div key={i} />;
          const rsvs = reservationsByDate.get(dateStr) ?? [];
          const isToday = dateStr === today;
          const isSelected = dateStr === selectedDate;
          const pending = rsvs.filter(r => r.status === 'pending').length;
          const confirmed = rsvs.filter(r => r.status === 'confirmed').length;

          return (
            <button
              key={dateStr}
              onClick={() => onSelectDate(dateStr)}
              className={cn(
                'relative flex flex-col items-center justify-start py-1.5 min-h-[52px] rounded-lg text-xs font-semibold transition-colors',
                isSelected ? 'bg-brand-500 text-white' : isToday ? 'bg-emerald-50 text-emerald-700' : 'hover:bg-gray-50 text-gray-700'
              )}
            >
              <span>{parseInt(dateStr.split('-')[2], 10)}</span>
              {rsvs.length > 0 && (
                <div className="flex items-center gap-0.5 mt-1 flex-wrap justify-center">
                  {pending > 0 && (
                    <span className={cn('px-1 py-0.5 rounded-sm text-[9px] font-bold', isSelected ? 'bg-white/30 text-white' : 'bg-amber-100 text-amber-700')}>
                      {pending}P
                    </span>
                  )}
                  {confirmed > 0 && (
                    <span className={cn('px-1 py-0.5 rounded-sm text-[9px] font-bold', isSelected ? 'bg-white/30 text-white' : 'bg-emerald-100 text-emerald-700')}>
                      {confirmed}C
                    </span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      <p className="text-[10px] text-gray-400 mt-3 text-center">
        {locale === 'es' ? 'P = Pendiente · C = Confirmada' : 'P = Pending · C = Confirmed'}
      </p>
    </div>
  );
}
