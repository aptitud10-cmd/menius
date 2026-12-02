import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { UUID_RE } from '@/lib/constants';
import { log } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * "Track my order" by phone (the Domino's Tracker pattern): a customer who lost
 * the tracking page (closed the Google/Instagram in-app browser, opened Safari)
 * types the phone from checkout and gets their open orders back.
 *
 * Privacy: the phone alone is NOT proof of being the customer (anyone who knows
 * your number could type it). So this only returns what the tracker already
 * shows without a token — order number, status, type. It never returns the
 * customer_token, so the link it builds opens the tracker WITHOUT name,
 * address, notes, driver location or the door photo (order-track nulls them).
 * Rate limited hard per IP so nobody can sweep phone numbers.
 */

const OPEN_STATUSES = ['pending', 'confirmed', 'preparing', 'ready'];
/** Today's orders only: an order left open for longer is the store forgetting to close it. */
const WINDOW_MS = 12 * 60 * 60 * 1000;

function digits(s: string): string {
  return s.replace(/\D/g, '');
}

/** Same phone despite formatting: "(718) 555-1234" = "+1 718 555 1234". */
function samePhone(a: string, b: string): boolean {
  const x = digits(a);
  const y = digits(b);
  if (x.length < 7 || y.length < 7) return false;
  if (x.length >= 10 && y.length >= 10) return x.slice(-10) === y.slice(-10);
  return x === y;
}

export async function POST(req: NextRequest) {
  const ip = getClientIP(req);
  const rl = await checkRateLimitAsync(`order-lookup:${ip}`, { limit: 8, windowSec: 600 });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  }
  const { restaurant_id, phone } = (body ?? {}) as { restaurant_id?: unknown; phone?: unknown };
  if (typeof restaurant_id !== 'string' || !UUID_RE.test(restaurant_id)) {
    return NextResponse.json({ error: 'invalid_restaurant' }, { status: 400 });
  }
  if (typeof phone !== 'string' || phone.length > 30) {
    return NextResponse.json({ error: 'invalid_phone' }, { status: 400 });
  }
  const phoneDigits = digits(phone);
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    return NextResponse.json({ error: 'invalid_phone' }, { status: 400 });
  }

  try {
    // Admin client: anon RLS can't read orders. Scoped to one restaurant, open
    // statuses and the last 12 h; the phone match happens here, in the server,
    // because customer_phone is stored as typed ("(718) 555-1234", "+1718…").
    const db = createAdminClient();
    const since = new Date(Date.now() - WINDOW_MS).toISOString();
    const { data, error } = await db
      .from('orders')
      .select('order_number, status, order_type, customer_phone, created_at, scheduled_for')
      .eq('restaurant_id', restaurant_id)
      .in('status', OPEN_STATUSES)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      log.error('[order-lookup] DB query failed', { restaurant_id, error: error.message });
      return NextResponse.json({ error: 'lookup_failed' }, { status: 500 });
    }

    const orders = (data ?? [])
      .filter((o) => typeof o.customer_phone === 'string' && samePhone(o.customer_phone, phone))
      .slice(0, 3)
      .map((o) => ({
        order_number: o.order_number,
        status: o.status,
        order_type: o.order_type,
        created_at: o.created_at,
        scheduled_for: o.scheduled_for,
      }));

    return NextResponse.json({ orders });
  } catch (err: unknown) {
    log.error('[order-lookup] unexpected', { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'lookup_failed' }, { status: 500 });
  }
}
