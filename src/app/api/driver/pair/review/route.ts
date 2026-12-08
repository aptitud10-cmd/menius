export const dynamic = 'force-dynamic';

import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { captureError } from '@/lib/error-reporting';
import { issueDriverSession } from '@/lib/driver-session';

const NO_STORE = { 'Cache-Control': 'no-store' };
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * POST /api/driver/pair/review { code } — acceso de los revisores de App Store y
 * Google Play. Ellos no tienen quién apruebe un código en el panel: escriben en la
 * app un código fijo (va en las notas para el revisor) y entran como el repartidor
 * de demostración.
 *
 * Solo funciona con las 3 variables puestas:
 *   DRIVER_REVIEW_CODE           el código (8+ caracteres)
 *   DRIVER_REVIEW_DRIVER_ID      el repartidor de demostración
 *   DRIVER_REVIEW_RESTAURANT_ID  su restaurante, que tiene que ser SOLO de demostración:
 *                                cada entrada repone TODOS sus pedidos como recién
 *                                asignados (el revisor anterior pudo entregarlos).
 * Sin ellas, 404. El restaurante se comprueba contra el del repartidor, así una
 * variable mal puesta no puede tocar los pedidos de un restaurante real.
 */
export async function POST(request: Request) {
  const expected = process.env.DRIVER_REVIEW_CODE ?? '';
  const driverId = process.env.DRIVER_REVIEW_DRIVER_ID ?? '';
  const restaurantId = process.env.DRIVER_REVIEW_RESTAURANT_ID ?? '';
  if (expected.length < 8 || !driverId || !restaurantId) {
    return NextResponse.json({ error: 'not_found' }, { status: 404, headers: NO_STORE });
  }

  const ip = getClientIP(request);
  const { allowed } = await checkRateLimitAsync(`driver-pair-review:${ip}`, { limit: 10, windowSec: 600 });
  if (!allowed) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: NO_STORE });

  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  if (typeof body?.code !== 'string' || body.code.length > 64 || !codeMatches(body.code, expected)) {
    return NextResponse.json({ error: 'invalid_code' }, { status: 401, headers: NO_STORE });
  }

  const db = createAdminClient();
  const { data: driver } = await db
    .from('drivers')
    .select('id, name, is_active, restaurant_id')
    .eq('id', driverId)
    .maybeSingle();
  if (!driver || !driver.is_active || driver.restaurant_id !== restaurantId) {
    captureError(new Error('driver review: demo driver missing or misconfigured'), { route: '/api/driver/pair/review' });
    return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: NO_STORE });
  }

  // Reponer los pedidos de demostración: asignados a este repartidor, listos para
  // salir y esperando que acepte (el aviso "Te asignaron" se ve al entrar).
  const now = new Date();
  const { data: orders } = await db.from('orders').select('id').eq('restaurant_id', restaurantId);
  for (const o of orders ?? []) {
    const { error } = await db
      .from('orders')
      .update({
        status: 'ready',
        driver_id: driver.id,
        driver_name: driver.name,
        driver_phone: null,
        driver_assigned_at: now.toISOString(),
        driver_offered_at: now.toISOString(),
        driver_accepted_at: null,
        driver_declined_at: null,
        driver_declined_name: null,
        driver_tracking_token: randomUUID(),
        driver_token_expires_at: new Date(now.getTime() + DAY_MS).toISOString(),
        driver_lat: null,
        driver_lng: null,
        driver_updated_at: null,
        driver_picked_up_at: null,
        driver_at_door_at: null,
        driver_wait_started_at: null,
        driver_delivered_at: null,
        delivery_photo_url: null,
        delivery_proof: null,
        delivery_failed_at: null,
        delivery_failure_reason: null,
        driver_failure_detail: null,
        driver_issue: null,
        driver_issue_at: null,
        batch_id: null,
        batch_seq: null,
        cancellation_reason: null,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', o.id)
      .eq('restaurant_id', restaurantId);
    if (error) captureError(error, { route: '/api/driver/pair/review', step: 'reset-order' });
  }

  // Lo que dejó el revisor anterior (notas de acceso, efectivo, alertas, recorrido):
  // cada revisor arranca de cero y no ve la ubicación de otro.
  const orderIds = (orders ?? []).map((o) => o.id);
  const cleanups = [
    db.from('address_entry_notes').delete().eq('restaurant_id', restaurantId),
    db.from('cash_handins').delete().eq('restaurant_id', restaurantId),
    db.from('driver_alerts').delete().eq('restaurant_id', restaurantId),
    ...(orderIds.length
      ? [
          db.from('order_location_points').delete().in('order_id', orderIds),
          db.from('order_location_latest').delete().in('order_id', orderIds),
        ]
      : []),
  ];
  for (const { error } of await Promise.all(cleanups)) {
    if (error) captureError(error, { route: '/api/driver/pair/review', step: 'reset-extras' });
  }

  const session = await issueDriverSession(db, driver, restaurantId);
  if (!('tokenHash' in session)) {
    captureError(session.error instanceof Error ? session.error : new Error(session.step), {
      route: '/api/driver/pair/review',
      step: session.step,
    });
    return NextResponse.json({ error: 'unavailable' }, { status: 500, headers: NO_STORE });
  }

  return NextResponse.json(
    { status: 'connected', tokenHash: session.tokenHash, driverName: driver.name ?? null },
    { headers: NO_STORE },
  );
}

/** Lo que escribe una persona: sin espacios ni guiones, mayúsculas. Tiempo constante. */
function codeMatches(input: string, expected: string): boolean {
  const norm = (s: string) => s.toUpperCase().replace(/[\s-]/g, '');
  const a = createHash('sha256').update(norm(input)).digest();
  const b = createHash('sha256').update(norm(expected)).digest();
  return timingSafeEqual(a, b);
}
