import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';
import { generateOrderToken } from '@/lib/order-token';

export const dynamic = 'force-dynamic';

/**
 * GET /api/public/app-checkout?slug=X
 *
 * Lo que la app MENIUS (comensal) necesita para cobrar en nativo: el token de
 * pedido que la página de checkout ya trae embebido (mismo token, misma
 * ventana de 1 h) y la cuenta Stripe del restaurante, que el checkout web ya
 * expone al navegador para Stripe Elements. Nada que la web no muestre hoy.
 */
export async function GET(request: NextRequest) {
  const ip = getClientIP(request);
  const rl = await checkRateLimitAsync(`app-checkout:${ip}`, { limit: 30, windowSec: 60 });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const slug = request.nextUrl.searchParams.get('slug');
  if (!slug || !/^[a-z0-9-]{1,80}$/.test(slug)) {
    return NextResponse.json({ error: 'slug required' }, { status: 400 });
  }

  const adminDb = createAdminClient();
  const { data: r } = await adminDb
    .from('restaurants')
    .select('id, currency, stripe_account_id, stripe_onboarding_complete')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (!r) {
    return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 });
  }

  const stripeAccount = r.stripe_onboarding_complete ? (r.stripe_account_id ?? null) : null;

  return NextResponse.json(
    {
      restaurantId: r.id,
      currency: (r.currency || 'usd').toLowerCase(),
      orderToken: generateOrderToken(r.id),
      stripeAccount,
      publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? null,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
