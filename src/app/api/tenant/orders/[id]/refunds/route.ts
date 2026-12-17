export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenant } from '@/lib/auth/get-tenant';
import { parseUnavailable } from '@/lib/orders/item-unavailable';
import { captureError } from '@/lib/error-reporting';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WINDOW_DAYS = 90;
/** Cancelaciones por cosas del restaurante: el cliente no pidió nada, no cuentan. */
const RESTAURANT_SIDE = new Set(['item_out', 'too_busy', 'closed', 'cant_meet_note', 'duplicate', 'restaurant_error', 'out_of_zone', 'not_accepted', 'auto_closed']);

/**
 * Antes de devolver plata (Counter, reembolsos 2026-12-17):
 *  - customer: cuántas devoluciones tuvo ESTE cliente en los últimos 90 días en
 *    esta tienda (otros pedidos). Es un aviso, no un bloqueo: decide el dueño.
 *    Lo de "No hay" no cuenta (fue el restaurante el que no tenía el plato), ni
 *    las cancelaciones por cosas del restaurante (muy lleno, cerrado, error…).
 *  - refunds: las devoluciones de este pedido (motivo, quién, cuándo), para el
 *    historial. Vacío si la migración 20261217a no está aplicada.
 */
export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const tenant = await getTenant({ allowDevice: true });
  if (!tenant) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const db = createAdminClient();
  const { data: order } = await db
    .from('orders')
    .select('id, customer_id, customer_email, customer_phone')
    .eq('id', id)
    .eq('restaurant_id', tenant.restaurantId)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();
  // Mismo cliente: su ficha, o el mismo email o teléfono (pedidos sin ficha).
  const who: string[] = [];
  if (order.customer_id) who.push(`customer_id.eq.${order.customer_id}`);
  const rawEmail = String(order.customer_email ?? '').trim();
  const phone = String(order.customer_phone ?? '').trim();
  // Solo caracteres seguros dentro del filtro .or() de PostgREST. Tal cual y en
  // minúsculas (los pedidos viejos pueden tenerlo guardado con mayúsculas).
  for (const e of new Set([rawEmail, rawEmail.toLowerCase()])) {
    if (e && /^[^\s,()"*%]+@[^\s,()"*%]+$/.test(e)) who.push(`customer_email.eq.${e}`);
  }
  if (/^\+?\d{6,15}$/.test(phone)) who.push(`customer_phone.eq.${phone}`);

  let count = 0;
  let total = 0;
  if (who.length) {
    const { data: past, error } = await db
      .from('orders')
      .select('id, status, cancellation_reason, refunded_amount, unavailable_items')
      .eq('restaurant_id', tenant.restaurantId)
      .neq('id', order.id)
      .gte('created_at', since)
      .gt('refunded_amount', 0)
      .or(who.join(','))
      .limit(200);
    if (error) captureError(error, { route: '/api/tenant/orders/[id]/refunds', step: 'history' });
    for (const o of past ?? []) {
      if (o.status === 'cancelled' && RESTAURANT_SIDE.has(String(o.cancellation_reason ?? ''))) continue;
      const unav = parseUnavailable(o.unavailable_items).filter((e) => e.refund === 'card').reduce((s, e) => s + e.amount, 0);
      const claimed = Math.round((Number(o.refunded_amount ?? 0) - unav) * 100) / 100;
      if (claimed > 0.009) { count += 1; total += claimed; }
    }
  }

  const { data: rows } = await db
    .from('order_refunds')
    .select('kind, amount, reason, note, items, via, created_at')
    .eq('order_id', order.id)
    .order('created_at', { ascending: true });

  return NextResponse.json(
    { customer: { count, total: Math.round(total * 100) / 100, days: WINDOW_DAYS }, refunds: rows ?? [] },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
