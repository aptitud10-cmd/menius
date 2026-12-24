export const dynamic = 'force-dynamic';

/**
 * "Llamar para probar" (Ajustes → Notificaciones, 2026-12-23): llama YA al
 * teléfono para alertas GUARDADO del restaurante con un mensaje de prueba, para
 * que el dueño oiga cómo suena y guarde el número. Solo el número guardado (no
 * uno que mande el navegador) y como mucho 3 por hora por restaurante.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { checkRateLimitAsync } from '@/lib/rate-limit';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { alertCallConfig, callLang, placeAlertCall } from '@/lib/notifications/alert-call';

const logger = createLogger('alert-call-test');

export async function POST() {
  try {
    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const cfg = alertCallConfig();
    if (!cfg) return NextResponse.json({ error: 'NOT_CONFIGURED' }, { status: 503 });

    const supabase = await createClient();
    const { data: r, error } = await supabase
      .from('restaurants')
      .select('alert_call_phone, alert_call_locale, locale')
      .eq('id', tenant.restaurantId)
      .maybeSingle();
    if (error) return NextResponse.json({ error: 'Internal error' }, { status: 500 });
    const row = r as { alert_call_phone: string | null; alert_call_locale: string | null; locale: string | null } | null;
    const to = row?.alert_call_phone;
    if (!to) return NextResponse.json({ error: 'NO_PHONE' }, { status: 400 });

    const { allowed } = await checkRateLimitAsync(`alert-call-test:${tenant.restaurantId}`, { limit: 3, windowSec: 3600 });
    if (!allowed) return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429 });

    const res = await placeAlertCall(cfg, to, 'test', callLang(row?.alert_call_locale, row?.locale));
    if (!res.ok) {
      logger.warn('test call failed', { restaurantId: tenant.restaurantId, error: res.error });
      return NextResponse.json({ error: 'CALL_FAILED' }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    logger.error('test call crashed', { error: err instanceof Error ? err.message : String(err) });
    captureError(err, { route: '/api/tenant/alert-call-test' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
