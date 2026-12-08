export const dynamic = 'force-dynamic';

import { createAdminClient } from '@/lib/supabase/admin';
import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { sanitizeText } from '@/lib/sanitize';
import { captureError } from '@/lib/error-reporting';
import { UUID_RE } from '@/lib/constants';
import { resolveTimezone } from '@/lib/date-utils';
import type { OperatingHours } from '@/lib/orders/business-hours';
import {
  checkReservationSlot,
  effectiveOpenDays,
  normalizeReservationConfig,
  reservationErrorMessage,
  type ReservationErrorCode,
} from '@/lib/reservations/booking';

// Columnas verificadas en supabase/schema.sql (tabla restaurants).
const RESTAURANT_COLUMNS =
  'id, locale, timezone, operating_hours, reservations_enabled, reservation_slot_minutes, reservation_max_party_size, reservation_open_days, reservation_open_time, reservation_close_time';

interface RestaurantReservationRow {
  id: string;
  locale: string | null;
  timezone: string | null;
  operating_hours: OperatingHours | null;
  reservations_enabled: boolean;
  reservation_slot_minutes: number | null;
  reservation_max_party_size: number | null;
  reservation_open_days: string[] | null;
  reservation_open_time: string | null;
  reservation_close_time: string | null;
}

function fail(
  code: ReservationErrorCode,
  status: number,
  locale: string | null | undefined,
  ctx?: Parameters<typeof reservationErrorMessage>[2],
) {
  return NextResponse.json({ error: reservationErrorMessage(code, locale, ctx), code }, { status });
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * GET /api/reservations?restaurant_id=…
 * Configuración pública que usa el widget del menú para armar fechas,
 * horarios y tamaños de grupo válidos. Sin datos privados.
 */
export async function GET(request: NextRequest) {
  const restaurantId = request.nextUrl.searchParams.get('restaurant_id') ?? '';
  if (!UUID_RE.test(restaurantId)) {
    return fail('invalid_restaurant', 400, null);
  }
  try {
    const adminDb = createAdminClient();
    const { data, error } = await adminDb
      .from('restaurants')
      .select(RESTAURANT_COLUMNS)
      .eq('id', restaurantId)
      .maybeSingle();
    if (error) {
      captureError(new Error(error.message), { route: '/api/reservations', method: 'GET' });
      return fail('server_error', 500, null);
    }
    const restaurant = data as RestaurantReservationRow | null;
    if (!restaurant) return fail('not_found', 404, null);

    const cfg = normalizeReservationConfig(restaurant);
    return NextResponse.json(
      {
        enabled: restaurant.reservations_enabled === true,
        timezone: resolveTimezone(restaurant.timezone),
        slotMinutes: cfg.slotMinutes,
        maxPartySize: cfg.maxPartySize,
        openTime: cfg.openTime,
        closeTime: cfg.closeTime,
        openDays: effectiveOpenDays(cfg, restaurant.operating_hours),
      },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
    );
  } catch (err: unknown) {
    captureError(err, { route: '/api/reservations', method: 'GET' });
    return fail('server_error', 500, null);
  }
}

/**
 * POST /api/reservations
 * Creates a new reservation from the public menu page.
 */
export async function POST(request: NextRequest) {
  let locale: string | null = null;
  try {
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      body = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      body = {};
    }
    locale = str(body.locale) || null;

    const ip = getClientIP(request);
    const { allowed } = await checkRateLimitAsync(`reservations:${ip}`, { limit: 5, windowSec: 300 });
    if (!allowed) return fail('too_many_requests', 429, locale);

    const restaurantId = str(body.restaurant_id);
    const customerName = str(body.customer_name);
    const customerPhone = str(body.customer_phone);
    const customerEmail = str(body.customer_email);
    const notes = str(body.notes);
    const reservedDate = str(body.reserved_date);
    const reservedTime = str(body.reserved_time);
    const partySize = Number(body.party_size);

    if (!UUID_RE.test(restaurantId)) return fail('invalid_restaurant', 400, locale);
    if (!customerName) return fail('name_required', 400, locale);
    if (!customerPhone && !customerEmail) return fail('contact_required', 400, locale);
    if (!reservedDate || !reservedTime) return fail('date_time_required', 400, locale);

    const adminDb = createAdminClient();
    const { data, error: restError } = await adminDb
      .from('restaurants')
      .select(RESTAURANT_COLUMNS)
      .eq('id', restaurantId)
      .maybeSingle();
    if (restError) {
      captureError(new Error(restError.message), { route: '/api/reservations' });
      return fail('server_error', 500, locale);
    }
    const restaurant = data as RestaurantReservationRow | null;
    if (!restaurant) return fail('not_found', 404, locale);
    locale = locale ?? restaurant.locale;
    if (!restaurant.reservations_enabled) return fail('not_enabled', 403, locale);

    // Fecha y hora son la hora de pared del restaurante: se validan en SU zona.
    const cfg = normalizeReservationConfig(restaurant);
    const slotError = checkReservationSlot({
      date: reservedDate,
      time: reservedTime,
      partySize,
      cfg,
      openDays: effectiveOpenDays(cfg, restaurant.operating_hours),
      timezone: resolveTimezone(restaurant.timezone),
    });
    if (slotError) {
      return fail(slotError, 400, locale, {
        maxPartySize: cfg.maxPartySize,
        openTime: cfg.openTime,
        closeTime: cfg.closeTime,
      });
    }

    const { data: reservation, error } = await adminDb
      .from('reservations')
      .insert({
        restaurant_id: restaurantId,
        customer_name: sanitizeText(customerName),
        customer_phone: customerPhone ? sanitizeText(customerPhone) : null,
        customer_email: customerEmail ? sanitizeText(customerEmail) : null,
        party_size: partySize,
        reserved_date: reservedDate,
        reserved_time: reservedTime,
        notes: notes ? sanitizeText(notes) : null,
        status: 'pending',
      })
      .select('id, reserved_date, reserved_time, party_size, status')
      .single();

    if (error) {
      captureError(new Error(error.message), { route: '/api/reservations' });
      return fail('server_error', 500, locale);
    }

    return NextResponse.json({ reservation }, { status: 201 });
  } catch (err: unknown) {
    captureError(err, { route: '/api/reservations' });
    return fail('server_error', 500, locale);
  }
}
