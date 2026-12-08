/**
 * POST   /api/driver/push-token  { token, platform, locale? }  → registra el teléfono
 *        (locale 'es'|'en' = idioma del teléfono: los avisos salen en ese idioma)
 * DELETE /api/driver/push-token  { token }            → lo saca (cerrar sesión)
 *
 * La app nativa manda su token de Expo al abrir; el Counter lo usa para que
 * "Te asignaron" suene en ese teléfono. Un teléfono vinculado a otro
 * repartidor se reasigna (expo_token es único).
 */
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getCurrentDriver } from '@/lib/auth/current-driver';
import { createAdminClient } from '@/lib/supabase/admin';
import { isExpoPushToken } from '@/lib/notifications/driver-push';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';

const logger = createLogger('api/driver/push-token');

async function limited(req: NextRequest): Promise<boolean> {
  const rl = await checkRateLimitAsync(`driver-push-token:${getClientIP(req)}`, { limit: 20, windowSec: 60 });
  return !rl.allowed;
}

export async function POST(req: NextRequest) {
  if (await limited(req)) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as { token?: unknown; platform?: unknown; locale?: unknown };
  if (!isExpoPushToken(body.token)) return NextResponse.json({ error: 'Invalid token' }, { status: 400 });
  if (body.platform !== 'android' && body.platform !== 'ios') {
    return NextResponse.json({ error: 'Invalid platform' }, { status: 400 });
  }
  // Opcional: las versiones viejas de la app no lo mandan (avisos en español).
  const locale = body.locale === 'es' || body.locale === 'en' ? body.locale : null;

  const me = await getCurrentDriver(req);
  if (!me.ok) return NextResponse.json({ error: 'Unauthorized' }, { status: me.status });

  const { error } = await createAdminClient()
    .from('driver_push_tokens')
    .upsert(
      {
        driver_id: me.driver.id,
        expo_token: body.token,
        platform: body.platform,
        ...(locale ? { locale } : {}),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'expo_token' },
    );
  if (error) {
    logger.error('push token upsert failed', { error: error.message });
    return NextResponse.json({ error: 'write failed' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (await limited(req)) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });

  const body = (await req.json().catch(() => ({}))) as { token?: unknown };
  if (!isExpoPushToken(body.token)) return NextResponse.json({ error: 'Invalid token' }, { status: 400 });

  const me = await getCurrentDriver(req);
  if (!me.ok) return NextResponse.json({ error: 'Unauthorized' }, { status: me.status });

  const { error } = await createAdminClient()
    .from('driver_push_tokens')
    .delete()
    .eq('expo_token', body.token)
    .eq('driver_id', me.driver.id);
  if (error) {
    logger.error('push token delete failed', { error: error.message });
    return NextResponse.json({ error: 'write failed' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
