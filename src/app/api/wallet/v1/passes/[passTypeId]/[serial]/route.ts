import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createLogger } from '@/lib/logger';
import { buildOrderPass, loadWalletOrder } from '@/lib/wallet/build-pass';
import { authorizePass } from '@/lib/wallet/web-service';

export const dynamic = 'force-dynamic';

const logger = createLogger('wallet');

/** Apple: la versión actual del pase (después de cada aviso). */
export async function GET(req: NextRequest, props: { params: Promise<{ passTypeId: string; serial: string }> }) {
  const { passTypeId, serial } = await props.params;
  const db = createAdminClient();
  const auth = await authorizePass(req, db, passTypeId, serial);
  if (!auth) return new NextResponse(null, { status: 401 });

  try {
    const order = await loadWalletOrder(db, auth.id);
    const pass = order ? await buildOrderPass(db, order) : null;
    if (!pass) return new NextResponse(null, { status: 404 });
    return new NextResponse(new Uint8Array(pass), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.pkpass',
        'Last-Modified': new Date().toUTCString(),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    logger.error('wallet pass refresh failed', { serial, error: err instanceof Error ? err.message : String(err) });
    return new NextResponse(null, { status: 500 });
  }
}
