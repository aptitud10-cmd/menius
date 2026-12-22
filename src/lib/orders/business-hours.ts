/**
 * Horario de atención: ¿está abierto en este momento (hora local del restaurante)?
 *
 * operating_hours = { monday: { open: "18:00", close: "02:00", closed?: false }, ... }
 * Un horario que cruza la medianoche (cierra antes de abrir, ej. 18:00–02:00)
 * sigue abierto la madrugada siguiente: el sábado 01:00 cae en el horario del
 * viernes. Antes se rechazaban esos pedidos (now >= open && now < close nunca
 * se cumple cuando close < open).
 */

export type DayHours = { open?: string | null; close?: string | null; closed?: boolean | null; fullDay?: boolean | null } | null | undefined;
export type OperatingHours = Record<string, DayHours>;

/**
 * Días puntuales (feriados), restaurants.special_hours: clave = fecha local
 * YYYY-MM-DD, valor = un día como los de operating_hours (+ nombre opcional).
 * Ese día manda sobre el horario semanal.
 */
export type SpecialDay = NonNullable<DayHours> & { label?: string | null };
export type SpecialHours = Record<string, SpecialDay | null | undefined>;

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function mins(hhmm: string): number | null {
  const [h, m] = hhmm.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

/** YYYY-MM-DD de una fecha "local" (sus getters ya están en la zona del restaurante). */
export function localDateKey(local: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${local.getFullYear()}-${p(local.getMonth() + 1)}-${p(local.getDate())}`;
}

function isEmpty(o: object | null | undefined): boolean {
  return !o || Object.keys(o).length === 0;
}

/** ¿Hay algún horario (semanal o días especiales)? Sin ninguno, la tienda está siempre abierta. */
export function hasSchedule(hours: OperatingHours | null | undefined, special?: SpecialHours | null): boolean {
  return !isEmpty(hours) || !isEmpty(special);
}

/**
 * Horario de un día: el especial si lo hay; si no, el de su día de la semana.
 * Sin horario semanal cargado (solo días especiales) los demás días son 24 h.
 */
export function dayFor(hours: OperatingHours, special: SpecialHours | null | undefined, local: Date, offsetDays: number): DayHours {
  const d = new Date(local.getFullYear(), local.getMonth(), local.getDate() + offsetDays);
  const sp = special?.[localDateKey(d)];
  if (sp) return sp;
  if (isEmpty(hours)) return { fullDay: true };
  return hours[DAYS[d.getDay()]];
}

/**
 * `local` = fecha cuyos getDay/getHours ya están en la zona del restaurante.
 * `special` = días puntuales: un feriado cerrado cierra aunque el día de la
 * semana abra (y un horario del día anterior que cruza la medianoche sigue
 * valiendo esa madrugada, porque el turno es del día anterior).
 */
export function isOpenAt(hours: OperatingHours, local: Date, special?: SpecialHours | null): boolean {
  const now = local.getHours() * 60 + local.getMinutes();
  const today = dayFor(hours ?? {}, special, local, 0);
  const yesterday = dayFor(hours ?? {}, special, local, -1);

  // Madrugada de un horario de ayer que cruza la medianoche.
  if (yesterday && !yesterday.closed && yesterday.open && yesterday.close) {
    const o = mins(yesterday.open), c = mins(yesterday.close);
    if (o != null && c != null && c < o && now < c) return true;
  }

  if (!today || today.closed) return false;
  if (today.fullDay) return true; // "todo el día" (el panel guarda 00:00–23:59)
  if (!today.open || !today.close) return true; // día abierto sin horas cargadas
  const o = mins(today.open), c = mins(today.close);
  if (o == null || c == null) return true;
  if (c > o) return now >= o && now < c;
  if (c === o) return true; // 24 h
  return now >= o; // cruza la medianoche: la parte de después de las 00:00 la cubre "ayer"
}

// toLocaleString({ timeZone }) arma un formateador nuevo en cada llamada, y el
// menú llama a inTimeZone muchas veces al cargar: uno por zona, reutilizado.
const tzFormats = new Map<string, Intl.DateTimeFormat>();

/** Fecha "local" (getters en la zona del restaurante) de un instante. */
export function inTimeZone(instant: Date, tz: string): Date {
  let f = tzFormats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    tzFormats.set(tz, f);
  }
  if (!Number.isFinite(instant.getTime())) return new Date(NaN);
  const n: Record<string, number> = {};
  for (const part of f.formatToParts(instant)) if (part.type !== 'literal') n[part.type] = Number(part.value);
  // Mismo resultado que new Date(instant.toLocaleString('en-US', { timeZone })): sin milisegundos.
  const d = new Date(n.year, n.month - 1, n.day, n.hour, n.minute, n.second);
  if (n.year < 100) d.setFullYear(n.year);
  return d;
}

/** scheduled_for válido: fecha real y al menos 5 min en el futuro (misma regla al guardar). */
export function validScheduledFor(raw: unknown, nowMs = Date.now()): Date | null {
  if (typeof raw !== 'string' || !raw) return null;
  const d = new Date(raw);
  return Number.isFinite(d.getTime()) && d.getTime() > nowMs + 5 * 60_000 ? d : null;
}

/**
 * Aviso mínimo (horas) que exige un carrito: el mayor `min_notice_hours` entre
 * las categorías de sus platos (catering de Buccaneer: 48). 0 = sin aviso.
 */
export function requiredNoticeHours(
  categoryIds: ReadonlyArray<string | null | undefined>,
  noticeByCategory: Readonly<Record<string, number | null | undefined>>,
): number {
  let max = 0;
  for (const id of categoryIds) {
    const h = id ? noticeByCategory[id] : 0;
    if (typeof h === 'number' && h > max) max = h;
  }
  return max;
}

/**
 * ¿La hora programada cumple el aviso? Sin aviso, siempre. `graceMs`: el
 * servidor perdona unos minutos (el cliente eligió el mínimo exacto y tardó en pagar).
 */
export function meetsNotice(scheduled: Date | null, hours: number, nowMs = Date.now(), graceMs = 0): boolean {
  if (hours <= 0) return true;
  return !!scheduled && scheduled.getTime() >= nowMs + hours * 3_600_000 - graceMs;
}

/**
 * When the restaurant next opens, from `local` (getters in the restaurant's
 * zone): daysAhead 0 = later today. null when no day of the next week opens
 * (or the hours say nothing). The menu shows "Closed now · Opens at 7 AM".
 */
export function nextOpening(hours: OperatingHours, local: Date, special?: SpecialHours | null): { daysAhead: number; minutes: number } | null {
  const now = local.getHours() * 60 + local.getMinutes();
  for (let d = 0; d <= 7; d++) {
    const day = dayFor(hours ?? {}, special, local, d);
    if (!day || day.closed) continue;
    const o = day.fullDay || !day.open ? 0 : mins(day.open);
    if (o == null) continue;
    if (d === 0 && o <= now) continue;
    return { daysAhead: d, minutes: o };
  }
  return null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MAX_SPECIAL_DAYS = 60;

/**
 * Días especiales tal como llegan del panel → lo que se guarda, o 'invalid'.
 * Se descartan los que ya pasaron (antes de `keepFromKey`: ayer en la fecha local del
 * restaurante, por un turno de ayer que cruza la medianoche): la lista no crece
 * sola año tras año. Vacío → null.
 */
export function sanitizeSpecialHours(raw: unknown, keepFromKey: string): SpecialHours | null | 'invalid' {
  if (raw == null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return 'invalid';
  const out: SpecialHours = {};
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    // '2026-02-31' no: Date lo pasaría a 3-mar y la clave nunca coincidiría.
    if (!DATE_RE.test(key)) return 'invalid';
    const dt = new Date(`${key}T12:00:00Z`);
    if (!Number.isFinite(dt.getTime()) || dt.toISOString().slice(0, 10) !== key) return 'invalid';
    if (!v || typeof v !== 'object' || Array.isArray(v)) return 'invalid';
    const d = v as Record<string, unknown>;
    const label = typeof d.label === 'string' ? d.label.trim().slice(0, 40) : '';
    let day: SpecialDay;
    if (d.closed === true) day = { closed: true };
    else if (d.fullDay === true) day = { fullDay: true };
    else {
      if (typeof d.open !== 'string' || typeof d.close !== 'string' || !TIME_RE.test(d.open) || !TIME_RE.test(d.close)) return 'invalid';
      if (dayHoursError(d.open, d.close)) return 'invalid';
      day = { open: d.open, close: d.close };
    }
    if (label) day.label = label;
    if (key >= keepFromKey) out[key] = day;
  }
  const keys = Object.keys(out).sort();
  if (keys.length > MAX_SPECIAL_DAYS) return 'invalid';
  if (keys.length === 0) return null;
  return Object.fromEntries(keys.map((k) => [k, out[k]]));
}

/** Closing earlier than opening (e.g. 18:00–02:00) means the day ends after midnight. */
export function crossesMidnight(open: string, close: string): boolean {
  const o = mins(open), c = mins(close);
  return o != null && c != null && c < o;
}

/**
 * Settings validation for one day's hours (isOpenAt supports overnight hours).
 * Only the same open and close time is rejected: the owner should use "24 h".
 */
export function dayHoursError(open: string, close: string): 'same_time' | null {
  return mins(open) != null && mins(open) === mins(close) ? 'same_time' : null;
}

export type HoursStatus =
  | { open: true; fullDay: boolean; closesAt: string | null }
  | { open: false; opensAt: { daysAhead: number; time: string } | null };

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function toMin(v: string | null | undefined): number | null {
  return v ? mins(v) : null;
}

/**
 * Estado de hoy con la misma regla que el menú (isOpenAt / nextOpening). null = sin horario cargado.
 * Lo usan la app del repartidor ("Tu restaurante") y el Counter ("Abierto hasta…").
 */
export function hoursStatus(raw: unknown, rawSpecial: unknown, tz: string, now: Date = new Date()): HoursStatus | null {
  const hours = (raw && typeof raw === 'object' ? raw : {}) as OperatingHours;
  const special = (rawSpecial && typeof rawSpecial === 'object' ? rawSpecial : null) as SpecialHours | null;
  if (!hasSchedule(hours, special)) return null;
  // Zona mal cargada (timezone se guarda sin validar): sin horario, nunca una pantalla en blanco.
  let local: Date;
  try {
    local = inTimeZone(now, tz || 'UTC');
  } catch {
    return null;
  }
  if (!Number.isFinite(local.getTime())) return null;

  if (!isOpenAt(hours, local, special)) {
    const next = nextOpening(hours, local, special);
    return { open: false, opensAt: next ? { daysAhead: next.daysAhead, time: hhmm(next.minutes) } : null };
  }

  const nowMin = local.getHours() * 60 + local.getMinutes();
  const yesterday: DayHours = dayFor(hours, special, local, -1);
  const yo = toMin(yesterday?.open), yc = toMin(yesterday?.close);
  // Madrugada de un horario de ayer que cruza la medianoche: cierra a la hora de ayer.
  if (yesterday && !yesterday.closed && yo != null && yc != null && yc < yo && nowMin < yc) {
    return { open: true, fullDay: false, closesAt: yesterday.close ?? null };
  }
  const today: DayHours = dayFor(hours, special, local, 0);
  const o = toMin(today?.open), c = toMin(today?.close);
  if (today?.fullDay || (o != null && o === c)) return { open: true, fullDay: true, closesAt: null };
  return { open: true, fullDay: false, closesAt: c != null ? today?.close ?? null : null };
}
