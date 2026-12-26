export const dynamic = 'force-dynamic';
export const maxDuration = 120;

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenant } from '@/lib/auth/get-tenant';
import { getStripe } from '@/lib/stripe';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';
import { deleteAccountPhotos, ordersWithPhoto } from '@/lib/account/delete-photos';
import { checkRateLimitAsync, getClientIP } from '@/lib/rate-limit';

const logger = createLogger('account-delete');

async function cancelSubscription(id: string): Promise<void> {
  try {
    await getStripe().subscriptions.cancel(id, { prorate: false });
  } catch (err) {
    // Ya no existe en Stripe: no hay nada que cobrar.
    if ((err as { code?: string } | null)?.code !== 'resource_missing') throw err;
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request);
    const { allowed } = await checkRateLimitAsync(`account-delete:${ip}`, { limit: 3, windowSec: 3600 });
    if (!allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': '3600' } });
    }

    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = await request.json();
    const { confirmation } = body;

    if (confirmation !== 'ELIMINAR' && confirmation !== 'DELETE') {
      return NextResponse.json({ error: 'Confirmación incorrecta.' }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const en = confirmation === 'DELETE';
    const adminDb = createAdminClient();

    // La cuenta se borra entera: TODOS los restaurantes del dueño, no solo el que
    // tiene abierto (borrar el usuario se lleva los demás en cascada).
    const { data: owned, error: ownedErr } = await adminDb
      .from('restaurants')
      .select('id')
      .eq('owner_user_id', user.id);
    if (ownedErr) throw new Error(ownedErr.message);
    const restaurantIds = owned.map((r) => r.id as string);

    const { data: subs, error: subsErr } = await adminDb
      .from('subscriptions')
      .select('stripe_subscription_id')
      .in('restaurant_id', restaurantIds)
      .not('stripe_subscription_id', 'is', null)
      .neq('status', 'canceled');
    if (subsErr) throw new Error(subsErr.message);

    // Antes de borrar nada: sin cuenta, el dueño ya no podría parar un cobro que siguiera vivo.
    try {
      for (const sub of subs) await cancelSubscription(sub.stripe_subscription_id as string);
    } catch (stripeErr) {
      captureError(stripeErr, { route: 'account-delete:stripe', userId: user.id });
      return NextResponse.json({
        error: en
          ? "We couldn't cancel your subscription, so nothing was deleted. Try again in a few minutes or write to hello@menius.app."
          : 'No pudimos cancelar tu suscripción, así que no borramos nada. Inténtalo en unos minutos o escribe a hola@menius.app.',
      }, { status: 502 });
    }

    const orderIds = await ordersWithPhoto(adminDb, restaurantIds);

    // Se lleva en cascada menú, pedidos, clientes, mesas, impresoras y tickets.
    // Admin client: RLS no debe frenar el borrado; el dueño ya se verificó arriba.
    const { error: deleteErr } = await adminDb
      .from('restaurants')
      .delete()
      .in('id', restaurantIds)
      .eq('owner_user_id', user.id);

    if (deleteErr) {
      captureError(new Error(deleteErr.message), { route: 'account-delete', userId: user.id });
      return NextResponse.json({
        error: en
          ? "We couldn't delete your account. Write to hello@menius.app."
          : 'No pudimos eliminar tu cuenta. Escribe a hola@menius.app.',
      }, { status: 500 });
    }

    // Lo que la cascada no alcanza. Si falla, la cuenta se borra igual y el aviso
    // lleva los datos para terminarlo a mano.
    const { error: subsDeleteErr } = await adminDb.from('subscriptions').delete().in('restaurant_id', restaurantIds);
    if (subsDeleteErr) {
      captureError(new Error(subsDeleteErr.message), { route: 'account-delete:subscriptions', restaurantIds });
    }
    try {
      const count = await deleteAccountPhotos(adminDb, { userId: user.id, restaurantIds, orderIds });
      logger.info('Account photos deleted', { count });
    } catch (photoErr) {
      captureError(photoErr, { route: 'account-delete:photos', userId: user.id, restaurantIds, orderIds });
    }

    // Delete profile
    await supabase.from('profiles').delete().eq('user_id', user.id);

    // Delete Supabase Auth user (requires service role key)
    try {
      await adminDb.auth.admin.deleteUser(user.id);
    } catch (authErr) {
      logger.error('Failed to delete auth user', {
        error: authErr instanceof Error ? authErr.message : String(authErr),
        userId: user.id,
      });
    }

    // Sign out
    await supabase.auth.signOut();

    return NextResponse.json({ success: true });
  } catch (err) {
    logger.error('Delete account failed', { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
