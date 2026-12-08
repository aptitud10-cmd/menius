/**
 * Reservaciones: configuración, horarios ofrecidos y validación.
 *
 * Lógica pura (sin DB) compartida por el widget público, la API y el panel,
 * para que los tres armen los mismos horarios y apliquen la misma regla.
 *
 * reserved_date + reserved_time son la hora de PARED del restaurante
 * (`date` + `time without time zone`): "hoy" y "ya pasó" se miden siempre en
 * `restaurants.timezone`, nunca en UTC del servidor ni en la zona del navegador.
 */
import { isDateString, localDateString, localDateTimeToUTC } from '@/lib/date-utils';
import type { OperatingHours } from '@/lib/orders/business-hours';

/** Claves de `restaurants.reservation_open_days`, en el orden de Date.getUTCDay(). */
export const RESERVATION_DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type ReservationDayKey = (typeof RESERVATION_DAY_KEYS)[number];

/** Claves de `restaurants.operating_hours` (mismo orden). */
const OPERATING_DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

/** Tope duro de la API (también limita lo que el dueño puede configurar). */
export const MAX_PARTY_SIZE_LIMIT = 50;
export const SLOT_MINUTES_OPTIONS = [15, 30, 45, 60] as const;

export const DEFAULT_RESERVATION_CONFIG: ReservationConfig = {
  slotMinutes: 30,
  maxPartySize: 10,
  openDays: [...RESERVATION_DAY_KEYS],
  openTime: '12:00',
  closeTime: '22:00',
};

export interface ReservationConfig {
  /** Minutos entre un horario y el siguiente. */
  slotMinutes: number;
  /** Personas máximas por reserva. */
  maxPartySize: number;
  /** Días que se aceptan reservas. */
  openDays: ReservationDayKey[];
  /** Primer horario, HH:MM. */
  openTime: string;
  /** Último horario que se ofrece (incluido), HH:MM. */
  closeTime: string;
}

/** Columnas tal cual vienen de `restaurants` (time = "12:00:00"). */
export interface ReservationSettingsRow {
  reservation_slot_minutes?: number | null;
  reservation_max_party_size?: number | null;
  reservation_open_days?: string[] | null;
  reservation_open_time?: string | null;
  reservation_close_time?: string | null;
}

/** "9:00", "09:00" o "09:00:00" → "09:00". null si no es una hora real (00:00–23:59). */
export function toHHMM(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutesToHHMM(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function isDayKey(v: unknown): v is ReservationDayKey {
  return typeof v === 'string' && (RESERVATION_DAY_KEYS as readonly string[]).includes(v);
}

/** Fila de DB → configuración usable, con los mismos valores por defecto que la DB. */
export function normalizeReservationConfig(row: ReservationSettingsRow | null | undefined): ReservationConfig {
  const d = DEFAULT_RESERVATION_CONFIG;
  const slot = Number(row?.reservation_slot_minutes);
  const max = Number(row?.reservation_max_party_size);
  const days = Array.isArray(row?.reservation_open_days)
    ? RESERVATION_DAY_KEYS.filter((k) => row!.reservation_open_days!.includes(k))
    : d.openDays;
  return {
    slotMinutes: Number.isInteger(slot) && slot >= 5 && slot <= 240 ? slot : d.slotMinutes,
    maxPartySize: Number.isInteger(max) && max >= 1 ? Math.min(max, MAX_PARTY_SIZE_LIMIT) : d.maxPartySize,
    openDays: days.filter(isDayKey),
    openTime: toHHMM(row?.reservation_open_time) ?? d.openTime,
    closeTime: toHHMM(row?.reservation_close_time) ?? d.closeTime,
  };
}

/**
 * Horarios que se ofrecen, de openTime a closeTime (incluido) cada slotMinutes.
 * Siempre HH:MM entre 00:00 y 23:59: nunca "24:00" ni "25:30". Si el cierre
 * no es posterior a la apertura, se ofrece hasta el final del día (una reserva
 * es fecha + hora del mismo día; la madrugada siguiente sería OTRA fecha).
 */
export function buildTimeSlots(cfg: Pick<ReservationConfig, 'openTime' | 'closeTime' | 'slotMinutes'>): string[] {
  const start = timeToMinutes(cfg.openTime);
  let end = timeToMinutes(cfg.closeTime);
  if (end <= start) end = 23 * 60 + 59;
  const step = Math.max(5, Math.floor(cfg.slotMinutes));
  const slots: string[] = [];
  for (let t = start; t <= end; t += step) slots.push(minutesToHHMM(t));
  return slots;
}

/** Día de la semana de una fecha YYYY-MM-DD (aritmética de calendario, sin zona). */
export function dayKeyOf(dateStr: string): ReservationDayKey {
  const [y, m, d] = dateStr.split('-').map(Number);
  return RESERVATION_DAY_KEYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/**
 * Días en que de verdad se reserva: los elegidos en Ajustes de reservaciones,
 * menos los que el horario de atención marca como cerrados.
 */
export function effectiveOpenDays(
  cfg: Pick<ReservationConfig, 'openDays'>,
  operatingHours: OperatingHours | null | undefined,
): ReservationDayKey[] {
  return cfg.openDays.filter((key) => {
    const idx = RESERVATION_DAY_KEYS.indexOf(key);
    const day = operatingHours?.[OPERATING_DAY_KEYS[idx]];
    return !(day && day.closed === true);
  });
}

/** Opciones de "personas" del widget: 1..máximo configurado. */
export function partySizeOptions(maxPartySize: number): number[] {
  const max = Math.max(1, Math.min(MAX_PARTY_SIZE_LIMIT, Math.floor(maxPartySize)));
  return Array.from({ length: max }, (_, i) => i + 1);
}

/** "Hoy" en la zona del restaurante (YYYY-MM-DD). */
export function restaurantToday(timezone: string, now: Date = new Date()): string {
  return localDateString(now, timezone);
}

/** Horarios de `dateStr` que todavía no pasaron (para hoy se esconden los vencidos). */
export function availableSlotsFor(
  dateStr: string,
  cfg: Pick<ReservationConfig, 'openTime' | 'closeTime' | 'slotMinutes'>,
  timezone: string,
  now: Date = new Date(),
): string[] {
  return buildTimeSlots(cfg).filter((slot) => {
    const at = localDateTimeToUTC(dateStr, slot, timezone);
    return at !== null && at.getTime() > now.getTime();
  });
}

export type ReservationErrorCode =
  | 'invalid_restaurant'
  | 'name_required'
  | 'contact_required'
  | 'date_time_required'
  | 'invalid_date'
  | 'invalid_time'
  | 'past'
  | 'party_size_invalid'
  | 'party_too_large'
  | 'closed_day'
  | 'outside_hours'
  | 'not_enabled'
  | 'not_found'
  | 'too_many_requests'
  | 'server_error';

export interface SlotCheckInput {
  date: string;
  time: string;
  partySize: number;
  cfg: ReservationConfig;
  /** Ya filtrados con effectiveOpenDays. */
  openDays: ReservationDayKey[];
  timezone: string;
  now?: Date;
}

/** Valida fecha, hora, tamaño del grupo y día según la configuración del restaurante. */
export function checkReservationSlot(input: SlotCheckInput): ReservationErrorCode | null {
  const { date, time, partySize, cfg, openDays, timezone } = input;
  const now = input.now ?? new Date();
  if (!isDateString(date)) return 'invalid_date';
  if (typeof time !== 'string' || !/^\d{2}:\d{2}$/.test(time) || toHHMM(time) !== time) return 'invalid_time';
  if (!Number.isInteger(partySize) || partySize < 1) return 'party_size_invalid';
  if (partySize > cfg.maxPartySize) return 'party_too_large';
  const at = localDateTimeToUTC(date, time, timezone);
  if (!at) return 'invalid_date';
  // Un minuto de gracia: el cliente eligió el horario y tardó en mandar.
  if (at.getTime() < now.getTime() - 60_000) return 'past';
  if (!openDays.includes(dayKeyOf(date))) return 'closed_day';
  if (!buildTimeSlots(cfg).includes(time)) return 'outside_hours';
  return null;
}

function fmt12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** Mensaje para el cliente, en su idioma. */
export function reservationErrorMessage(
  code: ReservationErrorCode,
  locale: string | null | undefined,
  ctx: { maxPartySize?: number; openTime?: string; closeTime?: string } = {},
): string {
  const en = locale === 'en';
  switch (code) {
    case 'invalid_restaurant':
    case 'not_found':
      return en ? 'We could not find this restaurant.' : 'No encontramos este restaurante.';
    case 'name_required':
      return en ? 'Please enter your name.' : 'Escribe tu nombre.';
    case 'contact_required':
      return en
        ? 'Leave a phone number or email so the restaurant can confirm.'
        : 'Deja un teléfono o un correo para que el restaurante pueda confirmarte.';
    case 'date_time_required':
      return en ? 'Choose a date and a time.' : 'Elige fecha y hora.';
    case 'invalid_date':
      return en ? 'That date is not valid.' : 'Esa fecha no es válida.';
    case 'invalid_time':
      return en ? 'That time is not valid.' : 'Esa hora no es válida.';
    case 'past':
      return en ? 'That time has already passed. Choose a later one.' : 'Ese horario ya pasó. Elige uno más tarde.';
    case 'party_size_invalid':
      return en ? 'Choose how many guests.' : 'Elige cuántas personas.';
    case 'party_too_large':
      return ctx.maxPartySize
        ? (en
          ? `Online bookings are for up to ${ctx.maxPartySize} guests. For larger groups, please call the restaurant.`
          : `Por internet se reserva hasta ${ctx.maxPartySize} personas. Para grupos más grandes, llama al restaurante.`)
        : (en ? 'That group is too large to book online. Please call the restaurant.' : 'Ese grupo es muy grande para reservar por internet. Llama al restaurante.');
    case 'closed_day':
      return en
        ? 'The restaurant does not take reservations that day. Choose another date.'
        : 'El restaurante no recibe reservaciones ese día. Elige otra fecha.';
    case 'outside_hours':
      return ctx.openTime && ctx.closeTime
        ? (en
          ? `Reservations are from ${fmt12(ctx.openTime)} to ${fmt12(ctx.closeTime)}. Choose a time from the list.`
          : `Se reserva de ${fmt12(ctx.openTime)} a ${fmt12(ctx.closeTime)}. Elige un horario de la lista.`)
        : (en ? 'Choose a time from the list.' : 'Elige un horario de la lista.');
    case 'not_enabled':
      return en ? 'This restaurant is not taking reservations right now.' : 'Este restaurante no está recibiendo reservaciones por ahora.';
    case 'too_many_requests':
      return en ? 'Too many attempts. Please wait a few minutes.' : 'Demasiados intentos. Espera unos minutos.';
    case 'server_error':
    default:
      return en ? 'We could not save your reservation. Please try again.' : 'No pudimos guardar tu reservación. Intenta de nuevo.';
  }
}
