/**
 * "Rendir el efectivo" (maqueta 30 de la app del repartidor).
 *
 * Lo que el repartidor entrega en caja = efectivo cobrado − sus propinas en
 * efectivo (el total del pedido YA incluye la propina), de las entregas en
 * efectivo del día de trabajo que todavía no rindió. Lo calcula SIEMPRE el
 * servidor: el teléfono no manda la cifra.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { businessDayStart } from '@/lib/daily-menu';

const cents = (n: unknown) => Math.round((Number(n) || 0) * 100);

export interface HandinRow {
  id: string;
  amount: number;
  collected: number;
  tips: number;
  currency: string;
  handedAt: string;
  confirmedAt: string | null;
  confirmedAmount: number | null;
}

export interface PendingCash {
  since: Date;
  currency: string;
  orderIds: string[];
  /** en dólares (no centavos) */
  collected: number;
  tips: number;
  amount: number;
}

/** Inicio del día de trabajo del restaurante (corte day_cutoff) y su moneda. */
export async function restaurantDay(admin: SupabaseClient, restaurantId: string): Promise<{ since: Date; currency: string }> {
  const { data } = await admin
    .from('restaurants')
    .select('timezone, day_cutoff, currency')
    .eq('id', restaurantId)
    .maybeSingle();
  return {
    since: businessDayStart(new Date(), (data?.timezone as string | null) ?? null, (data?.day_cutoff as string | null) ?? null),
    currency: (data?.currency as string | undefined) ?? 'USD',
  };
}

/** Rendiciones del repartidor de los últimos días (la más nueva primero). */
export async function recentHandins(admin: SupabaseClient, driverId: string, days = 8): Promise<{ rows: HandinRow[]; orderIds: Set<string> } | null> {
  const { data, error } = await admin
    .from('cash_handins')
    .select('id, amount, collected, tips, currency, order_ids, handed_at, confirmed_at, confirmed_amount')
    .eq('driver_id', driverId)
    .gte('handed_at', new Date(Date.now() - days * 86_400_000).toISOString())
    .order('handed_at', { ascending: false })
    .limit(30);
  if (error) return null;
  const orderIds = new Set<string>();
  const rows = (data ?? []).map((r) => {
    for (const id of (r.order_ids as string[] | null) ?? []) orderIds.add(id);
    return {
      id: r.id as string,
      amount: Number(r.amount),
      collected: Number(r.collected),
      tips: Number(r.tips),
      currency: r.currency as string,
      handedAt: r.handed_at as string,
      confirmedAt: (r.confirmed_at as string | null) ?? null,
      confirmedAmount: r.confirmed_amount == null ? null : Number(r.confirmed_amount),
    };
  });
  return { rows, orderIds };
}

/** Suma de las entregas en efectivo de la lista que todavía no están en una rendición. */
export function pendingFrom(
  orders: { id: string; total: unknown; tip_amount: unknown; payment_method: unknown }[],
  handed: Set<string>,
): { orderIds: string[]; collected: number; tips: number; amount: number } {
  let collected = 0;
  let tips = 0;
  const orderIds: string[] = [];
  for (const o of orders) {
    if (((o.payment_method as string | null) ?? 'cash') !== 'cash' || handed.has(o.id)) continue;
    collected += cents(o.total);
    tips += cents(o.tip_amount);
    orderIds.push(o.id);
  }
  return { orderIds, collected: collected / 100, tips: tips / 100, amount: (collected - tips) / 100 };
}
