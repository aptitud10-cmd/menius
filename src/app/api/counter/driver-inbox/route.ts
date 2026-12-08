export const dynamic = 'force-dynamic';

/**
 * Lo que mandan los repartidores desde su app y el encargado tiene que ver en el Counter:
 *   - emergencias sin atender (últimas 12 h)
 *   - efectivo entregado sin confirmar (últimos 2 días)
 *
 * GET  → { alerts: [...], handins: [...] }
 * POST { kind: 'ack_alert', id }                 → "Lo vi"
 * POST { kind: 'confirm_handin', id, amount? }   → "Confirmar" (amount = otra cifra contada)
 *
 * Las tablas no tienen policies (solo service role): se filtra SIEMPRE por el
 * restaurante del tenant.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenant } from '@/lib/auth/get-tenant';
import { UUID_RE } from '@/lib/constants';
import { createLogger } from '@/lib/logger';
import type { InboxAlert, InboxHandin } from '@/lib/orders/driver-inbox-types';

const logger = createLogger('counter-driver-inbox');

type Joined<T> = T | T[] | null;
const one = <T,>(v: Joined<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export async function GET() {
  const tenant = await getTenant({ allowDevice: true });
  if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  const admin = createAdminClient();

  const [alertsRes, handinsRes] = await Promise.all([
    admin
      .from('driver_alerts')
      .select('id, lat, lng, created_at, driver:drivers(name), order:orders(order_number, delivery_address)')
      .eq('restaurant_id', tenant.restaurantId)
      .is('acknowledged_at', null)
      .gte('created_at', new Date(Date.now() - 12 * 3_600_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(10),
    admin
      .from('cash_handins')
      .select('id, amount, currency, order_ids, handed_at, driver:drivers(name)')
      .eq('restaurant_id', tenant.restaurantId)
      .is('confirmed_at', null)
      .gte('handed_at', new Date(Date.now() - 48 * 3_600_000).toISOString())
      .order('handed_at', { ascending: true })
      .limit(20),
  ]);
  if (alertsRes.error || handinsRes.error) {
    logger.error('driver inbox read failed', { error: (alertsRes.error ?? handinsRes.error)?.message });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }

  const alerts: InboxAlert[] = (alertsRes.data ?? []).map((a) => {
    const order = one(a.order as Joined<{ order_number: string | null; delivery_address: string | null }>);
    return {
      id: a.id as string,
      driverName: one(a.driver as Joined<{ name: string }>)?.name ?? '',
      orderNumber: order?.order_number ?? null,
      address: order?.delivery_address ?? null,
      lat: (a.lat as number | null) ?? null,
      lng: (a.lng as number | null) ?? null,
      createdAt: a.created_at as string,
    };
  });
  const handins: InboxHandin[] = (handinsRes.data ?? []).map((h) => ({
    id: h.id as string,
    driverName: one(h.driver as Joined<{ name: string }>)?.name ?? '',
    amount: Number(h.amount),
    currency: h.currency as string,
    count: ((h.order_ids as string[] | null) ?? []).length,
    handedAt: h.handed_at as string,
  }));
  return NextResponse.json({ alerts, handins });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { kind?: unknown; id?: unknown; amount?: unknown };
  if (typeof body.id !== 'string' || !UUID_RE.test(body.id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  if (body.kind !== 'ack_alert' && body.kind !== 'confirm_handin') {
    return NextResponse.json({ error: 'Invalid kind' }, { status: 400 });
  }
  let amount: number | null = null;
  if (body.amount !== undefined && body.amount !== null) {
    if (typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount < 0 || body.amount > 100_000) {
      return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
    }
    amount = Math.round(body.amount * 100) / 100;
  }

  const tenant = await getTenant({ allowDevice: true });
  if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  const admin = createAdminClient();
  const now = new Date().toISOString();

  if (body.kind === 'ack_alert') {
    const { error } = await admin
      .from('driver_alerts')
      .update({ acknowledged_at: now, acknowledged_by: 'counter' })
      .eq('id', body.id)
      .eq('restaurant_id', tenant.restaurantId)
      .is('acknowledged_at', null);
    if (error) {
      logger.error('ack alert failed', { error: error.message });
      return NextResponse.json({ error: 'write failed' }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  // Confirmar: sin otra cifra, lo contado es lo que dijo la app.
  const { data: row, error: readErr } = await admin
    .from('cash_handins')
    .select('amount')
    .eq('id', body.id)
    .eq('restaurant_id', tenant.restaurantId)
    .maybeSingle();
  if (readErr) return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { error } = await admin
    .from('cash_handins')
    .update({ confirmed_at: now, confirmed_amount: amount ?? Number(row.amount), confirmed_by: 'counter' })
    .eq('id', body.id)
    .eq('restaurant_id', tenant.restaurantId)
    .is('confirmed_at', null);
  if (error) {
    logger.error('confirm handin failed', { error: error.message });
    return NextResponse.json({ error: 'write failed' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
