/**
 * POST /api/driver/entry-note  { token, note }  (app nativa, JWT del repartidor)
 *
 * "Nota de entrada" (maquetas 22/23): cómo se entra a esa dirección ("Timbre
 * roto, entrar por el costado"). Queda guardada por restaurante y dirección; la
 * ve el próximo repartidor que vaya ahí (GET /api/driver/order → entryNote).
 * note vacía = borrarla.
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getCurrentDriver } from '@/lib/auth/current-driver';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { addressKey } from '@/lib/orders/address-key';
import { createLogger } from '@/lib/logger';

const logger = createLogger('api/driver/entry-note');
const MAX = 280;

export async function POST(req: NextRequest) {
  const rl = await checkRateLimitAsync(`driver-entry-note:${getClientIP(req)}`, { limit: 20, windowSec: 60 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as { token?: unknown; note?: unknown };
  if (typeof body.token !== 'string' || !body.token || body.token.length > 200) {
    return NextResponse.json({ error: 'token required' }, { status: 400 });
  }
  if (typeof body.note !== 'string') return NextResponse.json({ error: 'note required' }, { status: 400 });
  const note = body.note.replace(/\s+/g, ' ').trim();
  if (note.length > MAX) return NextResponse.json({ error: 'note too long' }, { status: 400 });

  const me = await getCurrentDriver(req);
  if (!me.ok) return NextResponse.json({ error: 'Unauthorized' }, { status: me.status });

  const admin = createAdminClient();
  const { data: order, error } = await admin
    .from('orders')
    .select('id, restaurant_id, delivery_address')
    .eq('driver_tracking_token', body.token)
    .maybeSingle();
  if (error) return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  // Solo pedidos de SU restaurante: un repartidor no escribe notas en otro.
  if (!order || order.restaurant_id !== me.driver.restaurantId) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const key = addressKey(order.delivery_address as string | null);
  if (!key) return NextResponse.json({ error: 'Order has no address' }, { status: 409 });

  if (!note) {
    const { error: delErr } = await admin
      .from('address_entry_notes')
      .delete()
      .eq('restaurant_id', order.restaurant_id)
      .eq('address_key', key);
    if (delErr) {
      logger.error('entry note delete failed', { error: delErr.message });
      return NextResponse.json({ error: 'write failed' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, entryNote: null });
  }

  const updatedAt = new Date().toISOString();
  const { error: upErr } = await admin.from('address_entry_notes').upsert(
    {
      restaurant_id: order.restaurant_id,
      address_key: key,
      note,
      driver_id: me.driver.id,
      driver_name: me.driver.name.slice(0, 60),
      updated_at: updatedAt,
    },
    { onConflict: 'restaurant_id,address_key' },
  );
  if (upErr) {
    logger.error('entry note upsert failed', { error: upErr.message });
    return NextResponse.json({ error: 'write failed' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, entryNote: { text: note, by: me.driver.name, updatedAt } });
}
