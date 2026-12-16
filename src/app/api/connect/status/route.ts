export const dynamic = 'force-dynamic';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { getTenant } from '@/lib/auth/get-tenant';
import { isConnectAccountReady, isDirectChargeAccount, summarizeConnectAccount } from '@/lib/payments/connect-account';
import { registerWalletDomain } from '@/lib/payments/wallet-domain';
import { dueFields } from '@/lib/payments/connect-requirements';
import { notifyConnectChange } from '@/lib/payments/connect-notify';
import { captureError } from '@/lib/error-reporting';

export async function GET() {
  try {
    const tenant = await getTenant({ ownerOnly: true });
    if (!tenant) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const supabase = await createClient();
    const { data: restaurant } = await supabase
      .from('restaurants')
      .select('id, stripe_account_id, stripe_onboarding_complete, payment_methods_enabled')
      .eq('id', tenant.restaurantId)
      .maybeSingle();

    if (!restaurant) {
      return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 });
    }

    if (!restaurant.stripe_account_id) {
      return NextResponse.json({ connected: false, onboarding_complete: false, details_submitted: false, requirements_due: [], ...summarizeConnectAccount(null) });
    }

    const stripe = getStripe();
    const account = await stripe.accounts.retrieve(restaurant.stripe_account_id);

    const readyToProcessPayments =
      account.capabilities?.card_payments === 'active';

    // Una cuenta Express del modelo viejo no cobra directo: el dueño la
    // reemplaza tocando "Conectar" otra vez (/api/connect/onboard).
    const directCharge = isDirectChargeAccount(account);
    const isComplete = directCharge && isConnectAccountReady(account);

    if (isComplete && !restaurant.stripe_onboarding_complete) {
      await createAdminClient()
        .from('restaurants')
        .update({ stripe_onboarding_complete: true })
        .eq('id', restaurant.id);
    }

    // Apple Pay / Google Pay: dominio registrado en la cuenta del restaurante.
    // Cada vez que se abre Configuración (si ya está, no hace nada): así se
    // recupera solo si el webhook falló.
    if (isComplete) {
      await registerWalletDomain(account.id).catch((e: unknown) => {
        captureError(e, { route: '/api/connect/status', step: 'wallet_domain', accountId: account.id });
      });
    }

    if (!isComplete && restaurant.stripe_onboarding_complete) {
      await createAdminClient()
        .from('restaurants')
        .update({ stripe_onboarding_complete: false })
        .eq('id', restaurant.id);
    }

    // Mismo aviso que el webhook (#12, #13), por si el dueño vuelve de Stripe
    // antes de que llegue el evento: así el pago en línea que enciende MENIUS
    // ya viene en esta respuesta y el formulario de Ajustes no lo pisa al
    // guardar. Si el webhook ya lo hizo, no hace nada.
    let onlineEnabled = Array.isArray(restaurant.payment_methods_enabled)
      && (restaurant.payment_methods_enabled as unknown[]).includes('online');
    try {
      const notice = await notifyConnectChange(account.id, account);
      if (notice.online === 'turned_on') onlineEnabled = true;
    } catch (e: unknown) {
      captureError(e, { route: '/api/connect/status', step: 'notify', accountId: account.id });
    }

    const summary = summarizeConnectAccount(account);
    if (!directCharge && summary.state === 'active') summary.state = 'incomplete';

    return NextResponse.json({
      connected: true,
      onboarding_complete: isComplete,
      ready_to_process_payments: readyToProcessPayments,
      account_id: restaurant.stripe_account_id,
      // Pasos y lista de lo que falta en el cuadro de Stripe de Ajustes (#14).
      // Son nombres de campo de Stripe, no datos del dueño.
      details_submitted: account.details_submitted === true,
      requirements_due: dueFields(account.requirements),
      online_enabled: onlineEnabled,
      // state: not_connected | incomplete | in_review | rejected | active
      ...summary,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
