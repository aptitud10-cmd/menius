/**
 * GET /api/driver/restaurant
 * Hoja "Tu restaurante" de la app del repartidor (maquetas 42-43, aprobadas
 * 2026-12-09): se abre al tocar la píldora del restaurante en el inicio.
 *
 * Devuelve lo que le sirve al repartidor para decidir si vuelve ya:
 * - horario de hoy (abierto / cierra a las X / cerrado, abre X), en la zona del restaurante;
 * - demora de cocina o pedidos en pausa (lo mismo que ve el Counter);
 * - cuántos pedidos delivery están listos para salir y cuántos en preparación.
 *   Solo cuenta los que no tienen repartidor o son de ESTE repartidor (nunca los
 *   de otro) y no devuelve ningún dato de clientes, solo los dos números.
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClientFromToken, createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getDriverAuthUser } from '@/lib/auth/driver-auth';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { dayFor, hasSchedule, inTimeZone, isOpenAt, nextOpening, type DayHours, type OperatingHours, type SpecialHours } from '@/lib/orders/business-hours';

const logger = createLogger('api/driver/restaurant');

// Un delivery "listo" que nadie cerró en horas ya no es un pedido esperando.
const STALE_MS = 6 * 60 * 60 * 1000;
// Programados para más adelante no cuentan como "en preparación".
const SCHEDULED_AHEAD_MS = 60 * 60 * 1000;

type HoursStatus =
  | { open: true; fullDay: boolean; closesAt: string | null }
  | { open: false; opensAt: { daysAhead: number; time: string } | null };

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function toMin(v: string | null | undefined): number | null {
  if (!v) return null;
  const [h, m] = v.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

/** Estado de hoy con la misma regla que el menú (isOpenAt / nextOpening). null = sin horario cargado. */
function hoursStatus(raw: unknown, rawSpecial: unknown, tz: string): HoursStatus | null {
  const hours = (raw && typeof raw === 'object' ? raw : {}) as OperatingHours;
  const special = (rawSpecial && typeof rawSpecial === 'object' ? rawSpecial : null) as SpecialHours | null;
  if (!hasSchedule(hours, special)) return null;
  const local = inTimeZone(new Date(), tz || 'UTC');
  if (!Number.isFinite(local.getTime())) return null;

  if (!isOpenAt(hours, local, special)) {
    const next = nextOpening(hours, local, special);
    return { open: false, opensAt: next ? { daysAhead: next.daysAhead, time: hhmm(next.minutes) } : null };
  }

  const now = local.getHours() * 60 + local.getMinutes();
  const yesterday: DayHours = dayFor(hours, special, local, -1);
  const yo = toMin(yesterday?.open), yc = toMin(yesterday?.close);
  // Madrugada de un horario de ayer que cruza la medianoche: cierra a la hora de ayer.
  if (yesterday && !yesterday.closed && yo != null && yc != null && yc < yo && now < yc) {
    return { open: true, fullDay: false, closesAt: yesterday.close ?? null };
  }
  const today: DayHours = dayFor(hours, special, local, 0);
  const o = toMin(today?.open), c = toMin(today?.close);
  if (today?.fullDay || (o != null && o === c)) return { open: true, fullDay: true, closesAt: null };
  return { open: true, fullDay: false, closesAt: c != null ? today?.close ?? null : null };
}

export async function GET(req: NextRequest) {
  const user = await getDriverAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const authHeader = req.headers.get('authorization') ?? req.headers.get('Authorization');
  const bearer = authHeader?.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
  const supabase = bearer ? createClientFromToken(bearer) : await createClient();

  const { data: driver, error: driverError } = await supabase
    .from('drivers')
    .select('id, restaurant_id, is_active')
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (driverError) {
    logger.error('Error al resolver driver', { message: driverError.message });
    captureError(driverError, { route: 'GET /api/driver/restaurant' });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
  if (!driver) return NextResponse.json({ error: 'Driver not found' }, { status: 404 });
  if (!driver.is_active) return NextResponse.json({ error: 'Driver account is inactive' }, { status: 403 });

  // Admin client acotado a SU restaurante (resuelto arriba con su propio JWT):
  // el repartidor no tiene política de lectura sobre restaurants ni sobre pedidos ajenos.
  const admin = createAdminClient();
  const nowMs = Date.now();
  const since = new Date(nowMs - STALE_MS).toISOString();
  const scheduledLimit = new Date(nowMs + SCHEDULED_AHEAD_MS).toISOString();
  const mineOrFree = `driver_id.is.null,driver_id.eq.${driver.id}`;

  const [{ data: r, error: rError }, ready, cooking] = await Promise.all([
    admin
      .from('restaurants')
      .select('name, logo_url, address, phone, operating_hours, special_hours, timezone, orders_paused_until, busy_extra_minutes, busy_until')
      .eq('id', driver.restaurant_id)
      .maybeSingle(),
    admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', driver.restaurant_id)
      .eq('order_type', 'delivery')
      .eq('status', 'ready')
      .is('driver_picked_up_at', null)
      .gte('created_at', since)
      .or(mineOrFree),
    admin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('restaurant_id', driver.restaurant_id)
      .eq('order_type', 'delivery')
      .in('status', ['confirmed', 'preparing'])
      .gte('created_at', since)
      .or(`scheduled_for.is.null,scheduled_for.lte.${scheduledLimit}`)
      .or(mineOrFree),
  ]);

  if (rError || !r) {
    if (rError) {
      logger.error('Error al leer restaurante', { message: rError.message });
      captureError(rError, { route: 'GET /api/driver/restaurant' });
    }
    return NextResponse.json({ error: 'Restaurant not found' }, { status: rError ? 500 : 404 });
  }
  if (ready.error || cooking.error) {
    logger.warn('No se pudieron contar los pedidos', { message: (ready.error ?? cooking.error)?.message });
  }

  const pausedMs = r.orders_paused_until ? new Date(r.orders_paused_until as string).getTime() : NaN;
  const busyMs = r.busy_until ? new Date(r.busy_until as string).getTime() : NaN;
  const busyOn = Number.isFinite(busyMs) && busyMs > nowMs && Number(r.busy_extra_minutes) > 0;

  return NextResponse.json({
    name: (r.name as string | null) ?? null,
    logoUrl: (r.logo_url as string | null) || null,
    address: (r.address as string | null) || null,
    phone: (r.phone as string | null) || null,
    hours: hoursStatus(r.operating_hours, r.special_hours, (r.timezone as string | null) ?? 'UTC'),
    pausedUntil: Number.isFinite(pausedMs) && pausedMs > nowMs ? (r.orders_paused_until as string) : null,
    busy: busyOn ? { minutes: Number(r.busy_extra_minutes), until: r.busy_until as string } : null,
    // null = no se pudieron contar (la app no muestra ceros falsos).
    orders:
      ready.error || cooking.error ? null : { ready: ready.count ?? 0, cooking: cooking.count ?? 0 },
  });
}
