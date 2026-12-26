export const dynamic = 'force-dynamic';

/**
 * El dueño acepta los Términos y la Política de Privacidad desde el aviso del panel.
 * Solo el dueño en su celular o computadora: una tablet compartida no puede aceptar.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { hasAcceptedTerms, recordAcceptance } from '@/lib/legal/acceptances';
import { LEGAL_VERSIONS } from '@/lib/legal/versions';
import { getClientIP } from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  const tenant = await getTenant({ ownerOnly: true });
  if (!tenant) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { terms?: unknown; privacy?: unknown; locale?: unknown } | null;
  // Se acepta lo que se vio: si el texto cambió con la página abierta, hay que recargar.
  if (body?.terms !== LEGAL_VERSIONS.terms || body?.privacy !== LEGAL_VERSIONS.privacy) {
    return NextResponse.json({ error: 'OUTDATED' }, { status: 409 });
  }

  // Doble toque o dos pestañas: no repetir la constancia.
  if (await hasAcceptedTerms(tenant.restaurantId)) return NextResponse.json({ ok: true });

  const saved = await recordAcceptance({
    documents: ['terms', 'privacy'],
    userId: tenant.userId,
    restaurantId: tenant.restaurantId,
    locale: body.locale === 'en' ? 'en' : 'es',
    ip: getClientIP(request),
  });
  if (!saved) return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
