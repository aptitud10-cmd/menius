import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { walletConfig } from '@/lib/wallet/config';
import { DEVICE_RE } from '@/lib/wallet/web-service';

export const dynamic = 'force-dynamic';

/**
 * Apple: qué pases de este iPhone cambiaron desde `passesUpdatedSince`.
 * El "tag" es el instante (ms) del último cambio. Sin cambios: 204.
 * Apple no manda autorización en esta llamada; solo devuelve números de serie
 * (ids de pedido) que ese mismo iPhone ya tiene.
 */
export async function GET(req: NextRequest, props: { params: Promise<{ deviceId: string; passTypeId: string }> }) {
  const { deviceId, passTypeId } = await props.params;
  const cfg = walletConfig();
  if (!cfg || passTypeId !== cfg.passTypeId || !DEVICE_RE.test(deviceId)) return new NextResponse(null, { status: 404 });

  const sinceRaw = req.nextUrl.searchParams.get('passesUpdatedSince');
  const since = sinceRaw && /^\d{1,15}$/.test(sinceRaw) ? Number(sinceRaw) : 0;

  const db = createAdminClient();
  const { data } = await db
    .from('wallet_pass_registrations')
    .select('order_id, pass_updated_at')
    .eq('device_library_id', deviceId)
    .eq('pass_type_id', passTypeId);
  const rows = (data ?? []).map((r) => ({ serial: r.order_id as string, at: Date.parse(r.pass_updated_at as string) }));
  const changed = rows.filter((r) => r.at > since);
  if (changed.length === 0) return new NextResponse(null, { status: 204 });

  return NextResponse.json({
    serialNumbers: changed.map((r) => r.serial),
    lastUpdated: String(Math.max(...changed.map((r) => r.at))),
  });
}
