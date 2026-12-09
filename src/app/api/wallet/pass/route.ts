import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { UUID_RE } from '@/lib/constants';
import { createLogger } from '@/lib/logger';
import { buildOrderPass, loadWalletOrder } from '@/lib/wallet/build-pass';
import { walletConfig } from '@/lib/wallet/config';

export const dynamic = 'force-dynamic';

const logger = createLogger('wallet');

/**
 * "Add to Apple Wallet" del seguimiento: devuelve el .pkpass del pedido.
 * Solo con la llave del pedido (?t=), igual que los datos privados del seguimiento.
 */
export async function GET(req: NextRequest) {
  const rl = await checkRateLimitAsync(`wallet-pass:${getClientIP(req)}`, { limit: 20, windowSec: 60 });
  if (!rl.allowed) return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });

  const sp = req.nextUrl.searchParams;
  const orderNumber = sp.get('order');
  const restaurantId = sp.get('restaurant');
  const token = sp.get('t');
  if (!orderNumber || !restaurantId || !token || orderNumber.length > 40 || !UUID_RE.test(restaurantId) || token.length > 128) {
    return NextResponse.json({ error: 'missing_params' }, { status: 400 });
  }
  if (!walletConfig()) return NextResponse.json({ error: 'wallet_disabled' }, { status: 404 });

  try {
    const db = createAdminClient();
    const { data: row } = await db
      .from('orders')
      .select('id, customer_token, driver_tracking_token')
      .eq('order_number', orderNumber)
      .eq('restaurant_id', restaurantId)
      .maybeSingle();
    const r = row as { id: string; customer_token: string | null; driver_tracking_token: string | null } | null;
    if (!r || (token !== r.customer_token && token !== r.driver_tracking_token)) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    const order = await loadWalletOrder(db, r.id);
    const pass = order ? await buildOrderPass(db, order) : null;
    if (!pass) return NextResponse.json({ error: 'unavailable' }, { status: 404 });

    return new NextResponse(new Uint8Array(pass), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.pkpass',
        'Content-Disposition': `attachment; filename="order-${orderNumber.replace(/[^A-Za-z0-9-]/g, '')}.pkpass"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    logger.error('wallet pass failed', { orderNumber, error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
