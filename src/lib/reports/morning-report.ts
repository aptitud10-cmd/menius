/**
 * "Así fue ayer": el resumen que el dueño recibe cada mañana a las 7 (hora
 * del local). Los números salen de la base, nunca de la IA; la IA solo
 * escribe 2–3 frases que conectan esos números (morning-report-note.ts).
 *
 * Lo que un dueño de diner quiere saber con el café: cuánto vendió, si fue
 * mejor o peor que el mismo día de la semana pasada, qué salió más, y sobre
 * todo QUÉ SE PERDIÓ: pedidos que nadie aceptó y se cancelaron solos, los que
 * tardaron en aceptarse, entregas fallidas.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isSale, isReceivedOrder, saleAmount, SALE_FIELDS } from '@/lib/sales';
import { fetchProductSales } from '@/lib/sales-query';
import { addDaysToDateString, localDateString, localDayRange } from '@/lib/date-utils';
import { NOT_ACCEPTED_REASON } from '@/lib/orders/order-timeouts';

/** Columnas de `orders` que usa el resumen (todas verificadas en supabase/schema.sql). */
export const MORNING_ORDER_FIELDS =
  `id, total, tip_amount, order_type, created_at, cancellation_reason, customer_order_count, delivery_failed_at, incident, ${SALE_FIELDS}`;

export interface MorningOrderRow {
  id: string;
  total: number | string | null;
  tip_amount: number | string | null;
  order_type: string | null;
  created_at: string;
  cancellation_reason: string | null;
  customer_order_count: number | null;
  delivery_failed_at: string | null;
  incident: string | null;
  status: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
}

export interface StatusHistoryRow {
  order_id: string;
  from_status: string | null;
  to_status: string;
  created_at: string;
}

export interface MorningFacts {
  /** Día que se resume, YYYY-MM-DD en la zona del local. */
  date: string;
  sales: number;
  orders: number;
  avgTicket: number;
  tips: number;
  /** Mismo día de la semana anterior (null si ese día no hubo ventas). */
  lastWeek: { sales: number; orders: number; salesPct: number | null } | null;
  byType: { pickup: number; delivery: number; dineIn: number };
  top: { name: string; qty: number }[];
  /** Pedidos que se cancelaron solos porque nadie los aceptó a tiempo. */
  notAccepted: { count: number; amount: number; hours: number[] };
  /** Otras cancelaciones (las hizo el local o el cliente). */
  cancelled: number;
  /** Minutos promedio entre que entra el pedido y alguien lo acepta. */
  acceptAvgMin: number | null;
  /** Pedidos que tardaron más de 10 min en aceptarse. */
  acceptSlow: number;
  /** Hora local (0–23) con más pedidos recibidos, y cuántos. */
  peak: { hour: number; orders: number } | null;
  newCustomers: number;
  returningCustomers: number;
  deliveryFailed: number;
  incidents: number;
}

const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

function localHour(iso: string, timezone: string): number {
  const h = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date(iso))
    .find((p) => p.type === 'hour')?.value;
  return Number(h ?? 0) % 24;
}

/** Cálculo puro (sin base): lo prueban los tests con filas armadas a mano. */
export function computeMorningFacts(input: {
  date: string;
  timezone: string;
  orders: MorningOrderRow[];
  lastWeekOrders: MorningOrderRow[];
  history: StatusHistoryRow[];
  top: { name: string; qty: number }[];
}): MorningFacts {
  const { orders, lastWeekOrders, history, timezone } = input;
  const received = orders.filter(isReceivedOrder);
  const sales = orders.filter(isSale);

  // Ventas sin propina (saleAmount): la propina es del repartidor o del equipo.
  const salesTotal = round2(sales.reduce((s, o) => s + saleAmount(o), 0));
  const lwSales = lastWeekOrders.filter(isSale);
  const lwTotal = round2(lwSales.reduce((s, o) => s + saleAmount(o), 0));

  const notAcc = received.filter((o) => o.status === 'cancelled' && o.cancellation_reason === NOT_ACCEPTED_REASON);
  const otherCancel = received.filter((o) => o.status === 'cancelled' && o.cancellation_reason !== NOT_ACCEPTED_REASON);

  // Aceptación = primer paso desde 'pending' a algo que no sea cancelado.
  const createdById = new Map(orders.map((o) => [o.id, Date.parse(o.created_at)]));
  const firstAccept = new Map<string, number>();
  for (const h of history) {
    if (h.from_status !== 'pending' || h.to_status === 'cancelled' || h.to_status === 'pending') continue;
    const t = Date.parse(h.created_at);
    const prev = firstAccept.get(h.order_id);
    if (prev === undefined || t < prev) firstAccept.set(h.order_id, t);
  }
  const waits: number[] = [];
  for (const [id, t] of firstAccept) {
    const c = createdById.get(id);
    if (c === undefined || !Number.isFinite(c)) continue;
    // Los programados para más tarde esperan a propósito: no cuentan.
    const mins = (t - c) / 60000;
    if (mins >= 0 && mins < 120) waits.push(mins);
  }

  const perHour = new Map<number, number>();
  for (const o of received) {
    const h = localHour(o.created_at, timezone);
    perHour.set(h, (perHour.get(h) ?? 0) + 1);
  }
  let peak: MorningFacts['peak'] = null;
  for (const [hour, count] of perHour) {
    if (!peak || count > peak.orders || (count === peak.orders && hour < peak.hour)) peak = { hour, orders: count };
  }

  const type = (t: string | null) => (t === 'delivery' ? 'delivery' : t === 'pickup' ? 'pickup' : 'dineIn');
  const byType = { pickup: 0, delivery: 0, dineIn: 0 };
  for (const o of sales) byType[type(o.order_type)] += 1;

  return {
    date: input.date,
    sales: salesTotal,
    orders: sales.length,
    avgTicket: sales.length ? round2(salesTotal / sales.length) : 0,
    tips: round2(sales.reduce((s, o) => s + num(o.tip_amount), 0)),
    lastWeek: lwSales.length
      ? { sales: lwTotal, orders: lwSales.length, salesPct: lwTotal > 0 ? Math.round(((salesTotal - lwTotal) / lwTotal) * 100) : null }
      : null,
    byType,
    top: input.top.slice(0, 3),
    notAccepted: {
      count: notAcc.length,
      amount: round2(notAcc.reduce((s, o) => s + saleAmount(o), 0)),
      hours: [...new Set(notAcc.map((o) => localHour(o.created_at, timezone)))].sort((a, b) => a - b),
    },
    cancelled: otherCancel.length,
    acceptAvgMin: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null,
    acceptSlow: waits.filter((m) => m > 10).length,
    peak,
    newCustomers: sales.filter((o) => o.customer_order_count === 1).length,
    returningCustomers: sales.filter((o) => (o.customer_order_count ?? 0) > 1).length,
    deliveryFailed: received.filter((o) => !!o.delivery_failed_at).length,
    incidents: received.filter((o) => !!o.incident).length,
  };
}

/** El día de ayer en la zona del local, como rango UTC [start, end). */
export function yesterdayRange(timezone: string, now: Date = new Date()) {
  const date = addDaysToDateString(localDateString(now, timezone), -1);
  return localDayRange(date, date, timezone)!;
}

/** Trae de la base todo lo que necesita el resumen de `date` (YYYY-MM-DD local). */
export async function fetchMorningFacts(
  db: SupabaseClient,
  restaurantId: string,
  timezone: string,
  date: string,
): Promise<{ facts: MorningFacts; received: number }> {
  const day = localDayRange(date, date, timezone)!;
  const lw = localDayRange(addDaysToDateString(date, -7), addDaysToDateString(date, -7), timezone)!;

  const [{ data: orders, error: e1 }, { data: lwOrders, error: e2 }, products] = await Promise.all([
    db.from('orders').select(MORNING_ORDER_FIELDS)
      .eq('restaurant_id', restaurantId)
      .gte('created_at', day.start.toISOString()).lt('created_at', day.end.toISOString())
      .limit(5000),
    db.from('orders').select(`id, total, created_at, ${SALE_FIELDS}`)
      .eq('restaurant_id', restaurantId)
      .gte('created_at', lw.start.toISOString()).lt('created_at', lw.end.toISOString())
      .limit(5000),
    fetchProductSales(db, restaurantId, day.start.toISOString(), day.end.toISOString()),
  ]);
  if (e1 || e2) throw new Error(`morning-report orders: ${(e1 ?? e2)?.message}`);

  const rows = (orders ?? []) as unknown as MorningOrderRow[];
  const history: StatusHistoryRow[] = [];
  const ids = rows.map((o) => o.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from('order_status_history')
      .select('order_id, from_status, to_status, created_at')
      .in('order_id', ids.slice(i, i + 200))
      .eq('from_status', 'pending');
    if (error) throw new Error(`morning-report history: ${error.message}`);
    history.push(...((data ?? []) as StatusHistoryRow[]));
  }

  const top = Array.from(products.byProduct.values())
    .map((p) => ({ name: p.name ?? '—', qty: p.qty }))
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));

  const facts = computeMorningFacts({
    date,
    timezone,
    orders: rows,
    lastWeekOrders: (lwOrders ?? []) as unknown as MorningOrderRow[],
    history,
    top,
  });
  return { facts, received: rows.filter(isReceivedOrder).length };
}
