import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { authorizePass, DEVICE_RE, PUSH_TOKEN_RE } from '@/lib/wallet/web-service';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ deviceId: string; passTypeId: string; serial: string }> };

/** Apple: el cliente agregó el pase en este iPhone. 201 nuevo, 200 ya estaba. */
export async function POST(req: NextRequest, props: Params) {
  const { deviceId, passTypeId, serial } = await props.params;
  if (!DEVICE_RE.test(deviceId)) return new NextResponse(null, { status: 400 });
  let pushToken = '';
  try {
    const body = (await req.json()) as { pushToken?: unknown };
    pushToken = typeof body.pushToken === 'string' ? body.pushToken : '';
  } catch { /* cuerpo inválido */ }
  if (!PUSH_TOKEN_RE.test(pushToken)) return new NextResponse(null, { status: 400 });

  const db = createAdminClient();
  const order = await authorizePass(req, db, passTypeId, serial);
  if (!order) return new NextResponse(null, { status: 401 });

  const { data: existing } = await db
    .from('wallet_pass_registrations')
    .select('id')
    .eq('device_library_id', deviceId)
    .eq('pass_type_id', passTypeId)
    .eq('order_id', order.id)
    .maybeSingle();
  if (existing) {
    await db.from('wallet_pass_registrations').update({ push_token: pushToken }).eq('id', existing.id);
    return new NextResponse(null, { status: 200 });
  }
  const { error } = await db.from('wallet_pass_registrations').insert({
    order_id: order.id,
    device_library_id: deviceId,
    push_token: pushToken,
    pass_type_id: passTypeId,
  });
  return new NextResponse(null, { status: error ? 500 : 201 });
}

/** Apple: el cliente borró el pase de este iPhone. */
export async function DELETE(req: NextRequest, props: Params) {
  const { deviceId, passTypeId, serial } = await props.params;
  if (!DEVICE_RE.test(deviceId)) return new NextResponse(null, { status: 400 });
  const db = createAdminClient();
  const order = await authorizePass(req, db, passTypeId, serial);
  if (!order) return new NextResponse(null, { status: 401 });
  await db
    .from('wallet_pass_registrations')
    .delete()
    .eq('device_library_id', deviceId)
    .eq('pass_type_id', passTypeId)
    .eq('order_id', order.id);
  return new NextResponse(null, { status: 200 });
}
