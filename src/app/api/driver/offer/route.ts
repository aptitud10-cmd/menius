/**
 * POST /api/driver/offer  { orderId, action: 'accept' | 'decline' }
 *
 * Respuesta del repartidor a "Te asignaron" (app nativa, JWT).
 *  · accept  → driver_accepted_at. Devuelve el token del pedido para sumarlo al viaje.
 *  · decline → el pedido queda SIN repartidor y el Counter ve "<nombre> no puede".
 *    El token del ticket NO cambia: el QR impreso sigue sirviendo para el próximo.
 *    Solo con una oferta real (driver_offered_at) y antes de aceptar/recoger:
 *    después ya está en su viaje y se usa "Problema".
 *    Trade-off aceptado: el que rechazó conoce el token (lo vio en su lista) y
 *    sigue siendo válido hasta que el pedido se entregue; es del mismo equipo.
 *
 * Las dos escrituras son condicionales (driver_id = yo, sin recoger): si el
 * Counter lo reasignó en el medio, responde 409 y la app lo saca de la lista.
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getCurrentDriver } from '@/lib/auth/current-driver';
import { createAdminClient } from '@/lib/supabase/admin';
import { broadcastOrderUpdate } from '@/lib/realtime/broadcast-order';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';

const logger = createLogger('api/driver/offer');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLOSED = '("delivered","completed","cancelled")';

export async function POST(req: NextRequest) {
  const rl = await checkRateLimitAsync(`driver-offer:${getClientIP(req)}`, { limit: 30, windowSec: 60 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as { orderId?: unknown; action?: unknown };
  const orderId = typeof body.orderId === 'string' && UUID_RE.test(body.orderId) ? body.orderId : null;
  const action = body.action === 'accept' || body.action === 'decline' ? body.action : null;
  if (!orderId || !action) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const me = await getCurrentDriver(req);
  if (!me.ok) return NextResponse.json({ error: 'Unauthorized' }, { status: me.status });

  const admin = createAdminClient();
  const now = new Date().toISOString();

  if (action === 'accept') {
    const { data, error } = await admin
      .from('orders')
      .update({ driver_accepted_at: now, updated_at: now })
      .eq('id', orderId)
      .eq('driver_id', me.driver.id)
      .eq('restaurant_id', me.driver.restaurantId)
      .not('status', 'in', CLOSED)
      .select('id, driver_tracking_token, driver_accepted_at')
      .maybeSingle();
    if (error) {
      logger.error('accept failed', { error: error.message });
      return NextResponse.json({ error: 'write failed' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: 'not_yours' }, { status: 409 });
    return NextResponse.json({ ok: true, token: data.driver_tracking_token ?? null });
  }

  const { data, error } = await admin
    .from('orders')
    .update({
      driver_id: null,
      driver_name: null,
      driver_phone: null,
      driver_assigned_at: null,
      driver_offered_at: null,
      driver_accepted_at: null,
      driver_declined_at: now,
      driver_declined_name: me.driver.name,
      updated_at: now,
    })
    .eq('id', orderId)
    .eq('driver_id', me.driver.id)
    .eq('restaurant_id', me.driver.restaurantId)
    .not('driver_offered_at', 'is', null)
    .is('driver_accepted_at', null)
    .is('driver_picked_up_at', null)
    .not('status', 'in', CLOSED)
    .select('id, status')
    .maybeSingle();
  if (error) {
    logger.error('decline failed', { error: error.message });
    return NextResponse.json({ error: 'write failed' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'not_yours' }, { status: 409 });
  // El seguimiento del cliente deja de mostrar a este repartidor.
  void broadcastOrderUpdate(orderId, data.status as string);
  return NextResponse.json({ ok: true });
}
