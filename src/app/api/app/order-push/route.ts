export const dynamic = 'force-dynamic';

import { createAdminClient } from '@/lib/supabase/admin';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { isExpoPushToken } from '@/lib/notifications/driver-push';

const logger = createLogger('app:order-push');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLATFORMS = new Set(['ios', 'android']);

/**
 * La app MENIUS de clientes se suscribe a los avisos de UN pedido.
 *
 * Mismo candado que el web push (/api/push/subscribe): hace falta la llave del
 * cliente (`t` = orders.customer_token), porque los avisos llevan el enlace al
 * seguimiento con esa llave (nombre, dirección, GPS del repartidor, foto de la
 * puerta). El id del pedido no es secreto.
 *
 * Body: { order_id, t, expo_push_token, platform }
 * Con is_active=false borra la suscripción (el cliente apagó los avisos).
 */
export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request);
    const rl = await checkRateLimitAsync(`app-order-push:${ip}`, { limit: 20, windowSec: 60 });
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      order_id?: unknown;
      t?: unknown;
      expo_push_token?: unknown;
      platform?: unknown;
      is_active?: unknown;
    };

    const orderId = typeof body.order_id === 'string' ? body.order_id : '';
    const token = typeof body.t === 'string' ? body.t : '';
    if (!UUID_RE.test(orderId) || !token || token.length > 200) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }
    if (!isExpoPushToken(body.expo_push_token)) {
      return NextResponse.json({ error: 'Invalid expo_push_token' }, { status: 400 });
    }
    const expoToken = body.expo_push_token;
    const platform = typeof body.platform === 'string' && PLATFORMS.has(body.platform) ? body.platform : 'unknown';

    const adminDb = createAdminClient();

    const { data: order } = await adminDb
      .from('orders')
      .select('id, customer_token')
      .eq('id', orderId)
      .maybeSingle();
    if (!order || !order.customer_token || token !== String(order.customer_token)) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    if (body.is_active === false) {
      const { error } = await adminDb
        .from('app_order_push')
        .delete()
        .eq('order_id', orderId)
        .eq('expo_push_token', expoToken);
      if (error) {
        logger.error('unsubscribe failed', { error: error.message });
        return NextResponse.json({ error: 'Could not unsubscribe' }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    }

    const { error } = await adminDb
      .from('app_order_push')
      .upsert({ order_id: orderId, expo_push_token: expoToken, platform }, { onConflict: 'order_id,expo_push_token' });
    if (error) {
      logger.error('subscribe failed', { error: error.message });
      return NextResponse.json({ error: 'Could not subscribe' }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    logger.error('POST /api/app/order-push failed', { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
