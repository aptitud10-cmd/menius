// Lógica pura de la pantalla de cocina (KDS): tiempos, qué entra a cocina, el
// armado del riel de columnas y el All Day. Sin React, para poder probarla
// (src/__tests__/kds-model.test.ts).
import type { Order } from '@/types';
import { kitchenItems, type KitchenItem, type KitchenRawItem } from '@/lib/kitchen';
import { normalizeScreenThemeId, type ScreenThemeId } from '@/lib/counter-themes';

/** Estados que están en la cocina. 'pending' lo acepta el Counter; 'ready' ya salió. */
export const KITCHEN_STATUSES = new Set(['confirmed', 'preparing', 'almost_ready']);
export const DEFAULT_ETA_MIN = 15;
export const CANCELLED_SHOW_MS = 120_000;

/**
 * Minutos prometidos del pedido.
 * - Con `estimated_ready_minutes`: se toma tal cual. El Counter guarda lo que dice el
 *   botón ("Aceptar · 35 min" = 20 + 15 de ocupado), así que ya trae el modo ocupado.
 *   Antes la cocina le volvía a sumar el extra (contado dos veces) y al apagarse el
 *   modo ocupado los tickets saltaban a rojo de golpe.
 * - Sin dato (p. ej. aceptado desde el tablero de pedidos, que no manda minutos): 15 +
 *   el modo ocupado de ahora, como hacía la cocina antes.
 */
export function etaOf(o: Pick<Order, 'estimated_ready_minutes'>, busyExtra = 0): number {
  const n = Number(o.estimated_ready_minutes);
  if (o.estimated_ready_minutes != null && Number.isFinite(n) && n > 0) return n;
  return DEFAULT_ETA_MIN + Math.max(0, busyExtra);
}

/** Programado: entra a cocina a la hora pactada menos el tiempo de preparación. */
export function fireAtOf(o: Pick<Order, 'scheduled_for'>, eta: number): number | null {
  if (!o.scheduled_for) return null;
  const t = new Date(o.scheduled_for).getTime() - eta * 60_000;
  return Number.isFinite(t) ? t : null;
}

/** Desde cuándo corre el reloj del ticket: la hora de disparo (programados) o cuando el Counter lo aceptó. */
export function startOf(o: Order, eta = etaOf(o)): number {
  const fire = fireAtOf(o, eta);
  if (fire !== null) return fire;
  const prepared = (o as Order & { prepared_at?: string | null }).prepared_at;
  const t = new Date(prepared || o.created_at).getTime();
  return Number.isFinite(t) ? t : Date.now();
}

/** Ticket de cocina vivo, ya separado de lo que se arma en el mostrador. */
export function hasKitchenItems(o: Order): boolean {
  return itemsFor(o, 'all').length > 0;
}

/**
 * En la cocina ahora: estado de cocina, con algo que cocinar, y su hora ya llegó.
 * Sin tope de antigüedad: antes un pedido con más de 120 min desaparecía de la
 * cocina sin que nadie lo marcara listo (seguía "preparando" en la base). Ahora se
 * queda, en rojo, hasta que alguien lo cierre. Lo que la pantalla tiene en memoria ya
 * está acotado por las consultas (6 h + abiertos de hasta 48 h).
 */
export function isInKitchenNow(o: Order, now: number): boolean {
  if (!KITCHEN_STATUSES.has(o.status) || !hasKitchenItems(o)) return false;
  // 60 s de gracia: si el reloj de la tablet atrasa, un pedido recién aceptado igual entra.
  return startOf(o) <= now + 60_000;
}

/** Programado que todavía no entró a cocina. */
export function isUpcoming(o: Order, now: number): boolean {
  if (!KITCHEN_STATUSES.has(o.status) || !hasKitchenItems(o)) return false;
  return startOf(o) > now + 60_000;
}

export type TimeState = 'ok' | 'warn' | 'late';

export interface TicketTime {
  /** Minutos desde que entró a cocina ("22 min"). */
  elapsedMin: number;
  dueAt: number;
  /** Ámbar al 75 % del tiempo prometido, rojo al pasarse (como hasta ahora). */
  state: TimeState;
  /** Faltan N min (si no está atrasado). */
  leftMin: number;
  /** Atrasado N min (si lo está). */
  lateMin: number;
}

export function ticketTime(start: number, eta: number, now: number): TicketTime {
  const elapsedMs = Math.max(0, now - start);
  const dueAt = start + eta * 60_000;
  const late = now >= dueAt;
  const warn = !late && elapsedMs >= 0.75 * eta * 60_000;
  return {
    elapsedMin: Math.floor(elapsedMs / 60_000),
    dueAt,
    state: late ? 'late' : warn ? 'warn' : 'ok',
    leftMin: late ? 0 : Math.max(1, Math.ceil((dueAt - now) / 60_000)),
    // Atraso en minutos cumplidos, como los "22 min" de arriba: 22 con 18 prometidos = 4.
    lateMin: late ? Math.max(1, Math.floor((now - dueAt) / 60_000)) : 0,
  };
}

/** "4 min" · "1 h 5 min" (un pedido olvidado puede llevar horas). */
export function minutesLabel(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// ── Platos ───────────────────────────────────────────────────────────────────

// El parseo de modificadores no depende de la hora: se guarda por pedido y estación
// (antes se rehacía para todos los pedidos en cada tick del reloj).
const itemsCache = new WeakMap<object, Map<string, KitchenItem[]>>();

export function itemsFor(o: Order, station: string): KitchenItem[] {
  const raw = (o.items ?? []) as unknown as KitchenRawItem[];
  let byStation = itemsCache.get(raw);
  if (!byStation) { byStation = new Map(); itemsCache.set(raw, byStation); }
  let out = byStation.get(station);
  if (!out) { out = kitchenItems(raw, station); byStation.set(station, out); }
  return out;
}

/** "La carne en su propio plato" sale como renglón aparte (índice con decimales, sin producto). */
export function isPlateItem(it: Pick<KitchenItem, 'index'>): boolean {
  return !Number.isInteger(it.index);
}

/** "No Lettuce" → "NO Lettuce": la quita se grita, el resto se lee normal. */
export function shoutNo(text: string): string {
  return text.replace(/^\s*(no|sin)\b/i, (m) => m.trim().toUpperCase());
}

/** Estaciones con platos en el pedido (las de los platos de cocina con estación). */
export function stationsOf(o: Order): string[] {
  const set = new Set<string>();
  for (const it of itemsFor(o, 'all')) if (it.stationId) set.add(it.stationId);
  return Array.from(set);
}

/** All Day: cuántos de cada plato faltan (los tachados ya salieron), el más pedido primero. */
export function allDayRows(tickets: { orderId: string; items: KitchenItem[] }[], struck: Record<string, number[]>): [string, number][] {
  const m = new Map<string, number>();
  for (const t of tickets) {
    const done = new Set(struck[t.orderId] ?? []);
    for (const it of t.items) if (!done.has(it.index)) m.set(it.name, (m.get(it.name) ?? 0) + it.qty);
  }
  return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ── Riel de columnas ─────────────────────────────────────────────────────────

/** Ancho mínimo de columna (a escala 1) y separación: 5 tickets a 1280 px de ancho. */
export const MIN_COL = 236;
/** Con pocos tickets las columnas se ensanchan hasta esto (a escala 1). */
export const MAX_COL = 440;
export const RAIL_GAP = 12;

/**
 * Escala de la pantalla según el viewport: 1 hasta 1280 × 800; en un monitor de
 * cocina crece (1920 × 1080 → 1,35; 2560 × 1300 → 1,63) para leerse a 2 m.
 */
export function viewportScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.round(Math.min(1.75, Math.max(1, Math.min(width / 1280, height / 800))) * 100) / 100;
}

export function columnCount(width: number, scale = 1): number {
  return Math.max(1, Math.floor((width + RAIL_GAP) / (MIN_COL * scale + RAIL_GAP)));
}

export interface RailLayout {
  /** Columnas que entran a la vista. */
  n: number;
  /** Ancho de cada columna (px). */
  colW: number;
  /** Escala del texto de los tickets (1 = 1280 px con el riel lleno). */
  t: number;
  /** Pocos tickets: uno por columna, más anchos y con letra más grande. */
  spread: boolean;
}

/**
 * Ancho de columna y escala del texto. Con más tickets que columnas, columnas de
 * ~MIN_COL × escala. Con pocos, uno por columna y más anchos (hasta MAX_COL), con la
 * letra hasta un 35 % más grande: antes quedaban tarjetas de 240 px pegadas a la izquierda.
 */
export function railLayout(width: number, count: number, scale = 1): RailLayout {
  const n = columnCount(width, scale);
  const base = MIN_COL * scale;
  // Si con columnas hasta un 10 % más angostas (y la letra igual de más chica) entran
  // todos, mejor eso que mandar uno solo a "1 ticket más" con espacio libre al lado.
  const nTight = columnCount(width, scale * TIGHT);
  if (count > 0 && count <= nTight) {
    const colW = Math.min((width - (count - 1) * RAIL_GAP) / count, MAX_COL * scale);
    const grow = Math.min(1.35, 1 + Math.max(0, colW / base - 1) * 0.5);
    const shrink = Math.min(1, colW / base);
    return { n: Math.max(n, count), colW, t: Math.round(scale * grow * shrink * 100) / 100, spread: true };
  }
  return { n, colW: (width - (n - 1) * RAIL_GAP) / n, t: scale, spread: false };
}

/** Cuánto se puede angostar una columna (y achicar la letra) para no paginar. */
const TIGHT = 0.9;

/**
 * Columnas por páginas de `perPage` (lo que se ve). En el orden de vencimiento, cada
 * ticket va a la PRIMERA columna de la página que lo tiene entero (first-fit: un ticket
 * corto llena el hueco debajo de otro en vez de dejar alto vacío); si no entra en
 * ninguna, abre columna, y si la página ya está llena, abre la página siguiente. Así
 * "N tickets más" solo tiene tickets más nuevos que todos los que se ven.
 * Un ticket es siempre una sola columna de lectura: si solo es más alto que la pantalla
 * va solo en su columna (se desliza, con el Listo pegado abajo).
 */
export function packRail(heights: number[], height: number, gap = RAIL_GAP, perPage = Infinity): number[][] {
  const cols: { items: number[]; h: number }[] = [];
  let pageStart = 0;
  heights.forEach((th, i) => {
    for (let k = pageStart; k < cols.length; k++) {
      if (cols[k].h + gap + th <= height + 1) { cols[k].items.push(i); cols[k].h += gap + th; return; }
    }
    if (cols.length - pageStart >= perPage) pageStart = cols.length;
    cols.push({ items: [i], h: th });
  });
  return cols.map((c) => c.items);
}

// ── Estaciones ───────────────────────────────────────────────────────────────

export type StationTone = 'stCafe' | 'stGrafito' | 'stPizarra' | 'stArena';
export type StationIcon = 'egg' | 'flame' | 'pot' | 'snow' | 'chef';

const TONES: StationTone[] = ['stCafe', 'stGrafito', 'stPizarra', 'stArena'];

/**
 * Tono NEUTRAL + ícono de cada estación (maqueta aprobada). Los colores libres que se
 * eligen en el panel chocaban con los reservados (verde, azul, violeta, ámbar, rojo):
 * la cocina ya no los usa. El ícono sale del nombre; si no se reconoce, un gorro.
 */
export function stationLook(name: string, position: number): { tone: StationTone; icon: StationIcon } {
  const n = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/plancha|griddle|flat ?top|huevo|egg|breakfast|desayuno/.test(n)) return { tone: 'stCafe', icon: 'egg' };
  if (/parrilla|grill|broil|asador|brasa|char/.test(n)) return { tone: 'stGrafito', icon: 'flame' };
  if (/freidora|fry|fryer|frit|sopa|soup|olla|saute|wok/.test(n)) return { tone: 'stArena', icon: 'pot' };
  if (/frio|cold|salad|ensalad|garde|postre|dessert|sushi|raw/.test(n)) return { tone: 'stPizarra', icon: 'snow' };
  return { tone: TONES[((position % TONES.length) + TONES.length) % TONES.length], icon: 'chef' };
}

// ── Apariencia ───────────────────────────────────────────────────────────────

/**
 * La cocina sigue la apariencia del restaurante (la del Counter: counter_settings.screen_theme).
 * Sin fila en counter_settings (nunca se guardaron los ajustes del Counter) arranca en
 * Oscuro: es una pantalla que se mira de lejos en una cocina con poca luz. Ojo: si la
 * fila existe, la columna vale 'menius' (Claro) por defecto aunque nadie haya elegido
 * el tema a propósito; no hay forma de distinguirlo.
 */
export function kitchenThemeId(saved: string | null | undefined): ScreenThemeId {
  return saved == null || saved === '' ? 'midnight' : normalizeScreenThemeId(saved);
}

/** Error de las acciones del servidor que significa "esta sesión ya no vale". */
export function isAuthError(e: string | null | undefined): boolean {
  return !!e && /^(no autenticado|not authenticated|unauthorized|sin restaurante)$/i.test(e.trim());
}
