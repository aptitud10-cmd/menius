/**
 * GET /api/driver/profile
 * Lo que muestra "Tu perfil" en la app del repartidor (maquetas 39-41, 2026-12-08):
 * desde cuándo reparte, su restaurante (teléfono, dirección, ubicación) y sus
 * números de los últimos 7 días. Lo de hoy sale de /api/driver/shift.
 *
 * Minutos por entrega = de que sale con el pedido (driver_picked_up_at) a que lo
 * entrega (driver_delivered_at). Se ignoran tramos de más de 3 h: un "Entregado"
 * tocado horas después no es un viaje real y arruinaría el promedio.
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClientFromToken, createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getDriverAuthUser } from '@/lib/auth/driver-auth';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';

const logger = createLogger('api/driver/profile');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TRIP_MS = 3 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const user = await getDriverAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const authHeader = req.headers.get('authorization') ?? req.headers.get('Authorization');
  const bearer = authHeader?.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
  const supabase = bearer ? createClientFromToken(bearer) : await createClient();

  const { data: driver, error: driverError } = await supabase
    .from('drivers')
    .select('id, restaurant_id, is_active, created_at')
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (driverError) {
    logger.error('Error al resolver driver', { message: driverError.message });
    captureError(driverError, { route: 'GET /api/driver/profile' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
  if (!driver) return NextResponse.json({ error: 'Driver not found' }, { status: 404 });
  if (!driver.is_active) return NextResponse.json({ error: 'Driver account is inactive' }, { status: 403 });

  // Admin client acotado a ESTE driver y SU restaurante (resueltos arriba con su propio JWT).
  const admin = createAdminClient();
  const weekAgo = new Date(Date.now() - WEEK_MS).toISOString();
  const [{ data: restaurant }, { data: orders, error: ordersError }] = await Promise.all([
    admin
      .from('restaurants')
      .select('name, phone, address, latitude, longitude, currency')
      .eq('id', driver.restaurant_id)
      .maybeSingle(),
    admin
      .from('orders')
      .select('tip_amount, driver_picked_up_at, driver_delivered_at')
      .eq('driver_id', driver.id)
      .eq('restaurant_id', driver.restaurant_id)
      .eq('status', 'delivered')
      .gte('driver_delivered_at', weekAgo),
  ]);
  if (ordersError) {
    logger.error('Error al leer entregas de la semana', { message: ordersError.message });
    captureError(ordersError, { route: 'GET /api/driver/profile' });
  }

  let tipCents = 0;
  let tripMs = 0;
  let trips = 0;
  for (const o of orders ?? []) {
    tipCents += Math.round((Number(o.tip_amount) || 0) * 100);
    if (o.driver_picked_up_at && o.driver_delivered_at) {
      const ms = Date.parse(o.driver_delivered_at as string) - Date.parse(o.driver_picked_up_at as string);
      if (ms > 0 && ms <= MAX_TRIP_MS) {
        tripMs += ms;
        trips += 1;
      }
    }
  }

  const lat = restaurant?.latitude as number | null | undefined;
  const lng = restaurant?.longitude as number | null | undefined;

  return NextResponse.json({
    driverSince: (driver.created_at as string | null) ?? null,
    currency: (restaurant?.currency as string | undefined) ?? 'USD',
    restaurant: {
      name: (restaurant?.name as string | undefined) ?? null,
      phone: ((restaurant?.phone as string | null | undefined) || null),
      address: ((restaurant?.address as string | null | undefined) || null),
      coord: typeof lat === 'number' && typeof lng === 'number' ? [lng, lat] : null,
    },
    // null si no se pudo leer: la app muestra la sección sin números en vez de ceros falsos.
    week: ordersError
      ? null
      : {
          count: (orders ?? []).length,
          tips: tipCents / 100,
          avgMinutes: trips > 0 ? Math.round(tripMs / trips / 60000) : null,
        },
  });
}
