/**
 * POST /api/driver/cash-handin  (app nativa, JWT del repartidor; sin cuerpo)
 *
 * "Entregué el efectivo" (maqueta 30): guarda una rendición con lo que el
 * servidor calcula que debe entregar (efectivo − sus propinas en efectivo) de
 * las entregas del día que todavía no rindió. El encargado la confirma en el
 * Counter (o anota otra cifra). La cifra NUNCA viene del teléfono.
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getCurrentDriver } from '@/lib/auth/current-driver';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { pendingFrom, recentHandins, restaurantDay } from '@/lib/orders/cash-handin';
import { pingDriverInbox } from '@/lib/realtime/driver-inbox';
import { afterResponse } from '@/lib/server/after-response';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';

const logger = createLogger('api/driver/cash-handin');

export async function POST(req: NextRequest) {
  const rl = await checkRateLimitAsync(`driver-cash-handin:${getClientIP(req)}`, { limit: 10, windowSec: 60 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });

  const me = await getCurrentDriver(req);
  if (!me.ok) return NextResponse.json({ error: 'Unauthorized' }, { status: me.status });

  const admin = createAdminClient();
  const { since, currency } = await restaurantDay(admin, me.driver.restaurantId);
  const [{ data: orders, error }, handins] = await Promise.all([
    admin
      .from('orders')
      .select('id, total, tip_amount, payment_method')
      .eq('driver_id', me.driver.id)
      .eq('restaurant_id', me.driver.restaurantId)
      .eq('status', 'delivered')
      .gte('driver_delivered_at', since.toISOString()),
    recentHandins(admin, me.driver.id),
  ]);
  if (error || !handins) {
    logger.error('cash handin read failed', { error: error?.message ?? 'handins' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }

  const pending = pendingFrom((orders ?? []) as { id: string; total: unknown; tip_amount: unknown; payment_method: unknown }[], handins.orderIds);
  // Nada que rendir (dos toques seguidos, o todo era con tarjeta).
  if (pending.orderIds.length === 0) return NextResponse.json({ ok: true, skipped: true });

  const { data: row, error: insErr } = await admin
    .from('cash_handins')
    .insert({
      restaurant_id: me.driver.restaurantId,
      driver_id: me.driver.id,
      amount: pending.amount,
      collected: pending.collected,
      tips: pending.tips,
      currency,
      order_ids: pending.orderIds,
    })
    .select('id, handed_at')
    .single();
  if (insErr) {
    logger.error('cash handin insert failed', { error: insErr.message });
    captureError(insErr, { route: 'POST /api/driver/cash-handin' });
    return NextResponse.json({ error: 'write failed' }, { status: 500 });
  }
  afterResponse(() => pingDriverInbox(me.driver.restaurantId));
  return NextResponse.json({
    ok: true,
    handin: {
      id: row.id,
      amount: pending.amount,
      collected: pending.collected,
      tips: pending.tips,
      currency,
      handedAt: row.handed_at,
      confirmedAt: null,
      confirmedAmount: null,
    },
  });
}
