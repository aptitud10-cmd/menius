import type { SupabaseClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import { getStripe } from '@/lib/stripe';
import { isStripePaymentIntent } from '@/lib/payments/stripe-ids';
import { createLogger } from '@/lib/logger';
import { captureError } from '@/lib/error-reporting';

const logger = createLogger('cancel-abandoned');

/** Estados en los que el cobro ya entró o está entrando: el pedido NO se cancela. */
const IN_FLIGHT: ReadonlySet<string> = new Set(['succeeded', 'processing', 'requires_capture']);

/** Por pasada: es el primer paso del monitor y no puede comerse su minuto. */
const BATCH = 25;
const TIME_BUDGET_MS = 20_000;

/**
 * Pedidos online que nadie pagó (creados antes de `beforeIso`): se cancelan.
 *
 * Con la página de Stripe bastaba con cancelar el pedido (la sesión vence a las
 * 24 h). El cobro dentro de la tienda es un PaymentIntent y NO vence: una hoja
 * de pago que quedó abierta podría cobrar después. Por eso, por cada pedido:
 *   1. se cancela su PaymentIntent en Stripe (si todavía se puede);
 *   2. si el cobro ya entró o está entrando, el pedido se deja como está
 *      (el webhook lo marca pagado);
 *   3. si Stripe no responde, se reintenta en la próxima pasada.
 * Si igual llegara un pago a un pedido cancelado, el webhook lo devuelve solo
 * y avisa al dueño (payments/webhook, refundPaymentForCancelledOrder).
 */
export async function cancelAbandonedOrders(
  db: SupabaseClient,
  beforeIso: string,
  stripe: Pick<Stripe, 'paymentIntents'> | null = null,
  now: () => number = Date.now,
): Promise<{ cancelled: number; kept: number; retryLater: number }> {
  const result = { cancelled: 0, kept: 0, retryLater: 0 };
  const startedAt = now();
  const { data: rows, error } = await db
    .from('orders')
    .select('id, payment_intent_id, stripe_account_id')
    .eq('status', 'pending')
    .in('payment_method', ['online', 'wallet'])
    .neq('payment_status', 'paid')
    .lt('created_at', beforeIso)
    .order('created_at', { ascending: true })
    .limit(BATCH);
  if (error) {
    logger.warn('Failed to read abandoned unpaid online orders', { error: error.message });
    return result;
  }

  for (const row of (rows ?? []) as { id: string; payment_intent_id: string | null; stripe_account_id: string | null }[]) {
    // Lo que no entra en esta pasada queda para la próxima.
    if (now() - startedAt > TIME_BUDGET_MS) break;
    const pi = row.payment_intent_id;
    if (isStripePaymentIntent(pi) && row.stripe_account_id) {
      const opts = { stripeAccount: row.stripe_account_id };
      try {
        // Dentro del try: sin llave de Stripe (preview) no se cae el monitor.
        const client = stripe ?? getStripe();
        const intent = await client.paymentIntents.retrieve(pi, {}, opts);
        if (IN_FLIGHT.has(intent.status)) {
          // Cobrado hace más de un día y el pedido sigue sin marcar: el
          // webhook se perdió o lo rechazó. No se cancela (la plata entró),
          // pero tampoco puede quedar invisible: alerta a Sentry.
          if (intent.status === 'succeeded') {
            logger.error('Order paid in Stripe but still unpaid in MENIUS after 25 h', { orderId: row.id, paymentIntentId: pi });
            captureError(new Error('Paid order never marked paid (webhook missing?)'), {
              context: 'cancel-abandoned-paid-unmarked', orderId: row.id, paymentIntentId: pi,
            });
          }
          result.kept++;
          continue;
        }
        if (intent.status !== 'canceled') {
          await client.paymentIntents.cancel(pi, { cancellation_reason: 'abandoned' }, opts);
        }
      } catch (err) {
        const e = err as { type?: string; code?: string; raw?: { payment_intent?: { status?: string } } };
        // Se pagó justo ahora (Stripe no deja cancelar un cobro hecho).
        const status = e?.raw?.payment_intent?.status;
        if (status && IN_FLIGHT.has(status)) {
          result.kept++;
          continue;
        }
        // El cobro ya no existe en esa cuenta (cuenta desconectada, borrado):
        // no hay nada que pueda cobrar, el pedido se cancela igual.
        const gone = e?.code === 'resource_missing' || e?.type === 'StripePermissionError';
        if (!gone) {
          logger.warn('Could not cancel PaymentIntent of abandoned order — retry next run', {
            orderId: row.id,
            error: err instanceof Error ? err.message : String(err),
          });
          captureError(err, { context: 'cancel-abandoned-pi', orderId: row.id });
          result.retryLater++;
          continue;
        }
      }
    }

    const { error: updErr } = await db
      .from('orders')
      .update({ status: 'cancelled' })
      .eq('id', row.id)
      .eq('status', 'pending')
      .neq('payment_status', 'paid');
    if (updErr) {
      logger.warn('Failed to cancel abandoned unpaid online order', { orderId: row.id, error: updErr.message });
      continue;
    }
    result.cancelled++;
  }
  return result;
}
