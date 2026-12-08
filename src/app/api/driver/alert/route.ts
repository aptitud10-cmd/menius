/**
 * POST /api/driver/alert  { kind: 'emergency', token?, lat?, lng? }  (app nativa, JWT)
 *
 * "Emergencia" (maqueta 29): avisa al encargado en el Counter, con la
 * ubicación del repartidor. El 911 lo llama la app; esto es para que el
 * restaurante se entere al instante.
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getCurrentDriver } from '@/lib/auth/current-driver';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { pingDriverInbox } from '@/lib/realtime/driver-inbox';
import { afterResponse } from '@/lib/server/after-response';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';

const logger = createLogger('api/driver/alert');

const coord = (v: unknown, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? v : null;

export async function POST(req: NextRequest) {
  const rl = await checkRateLimitAsync(`driver-alert:${getClientIP(req)}`, { limit: 6, windowSec: 60 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as { kind?: unknown; token?: unknown; lat?: unknown; lng?: unknown };
  if (body.kind !== 'emergency') return NextResponse.json({ error: 'kind must be emergency' }, { status: 400 });
  const lat = coord(body.lat, 90);
  const lng = coord(body.lng, 180);
  const token = typeof body.token === 'string' && body.token.length <= 200 ? body.token : null;

  const me = await getCurrentDriver(req);
  if (!me.ok) return NextResponse.json({ error: 'Unauthorized' }, { status: me.status });

  const admin = createAdminClient();
  // El pedido que llevaba (opcional): el Counter muestra el número y la dirección.
  let orderId: string | null = null;
  if (token) {
    const { data } = await admin
      .from('orders')
      .select('id, restaurant_id')
      .eq('driver_tracking_token', token)
      .maybeSingle();
    if (data && data.restaurant_id === me.driver.restaurantId) orderId = data.id as string;
  }

  const { error } = await admin.from('driver_alerts').insert({
    restaurant_id: me.driver.restaurantId,
    driver_id: me.driver.id,
    order_id: orderId,
    kind: 'emergency',
    lat,
    lng,
  });
  if (error) {
    logger.error('driver alert insert failed', { error: error.message });
    captureError(error, { route: 'POST /api/driver/alert' });
    return NextResponse.json({ error: 'write failed' }, { status: 500 });
  }
  afterResponse(() => pingDriverInbox(me.driver.restaurantId));
  return NextResponse.json({ ok: true });
}
