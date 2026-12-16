import type { SupabaseClient } from '@supabase/supabase-js';
import { createLogger } from '@/lib/logger';

const logger = createLogger('fill-customer-email');

// Mismo criterio que customer-email-data: un email inválido hace que Resend
// rechace el envío entero.
const EMAIL_RE = /^[^\s@,;/<>"]+@[^\s@,;/<>"]+\.[a-z]{2,}$/i;

export function cleanPayerEmail(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return s && s.length <= 254 && EMAIL_RE.test(s) ? s : null;
}

/**
 * El email es opcional en el checkout de MENIUS, pero Stripe Checkout lo pide
 * siempre y Apple/Google Pay lo dan. Si el cliente no lo escribió en MENIUS,
 * se guarda el del pago para que le lleguen el recibo, la hora y el aviso de
 * cancelado/reembolso (antes no recibía nada: prueba 1, 2026-12-15).
 * Nunca pisa un email que el cliente sí escribió. No tira: un fallo acá no
 * puede frenar el pago.
 */
export async function fillMissingCustomerEmail(
  db: SupabaseClient,
  orderId: string,
  email: unknown,
): Promise<void> {
  const clean = cleanPayerEmail(email);
  if (!clean) return;
  const { error } = await db
    .from('orders')
    .update({ customer_email: clean })
    .eq('id', orderId)
    .or('customer_email.is.null,customer_email.eq.');
  if (error) logger.warn('Could not save payer email', { orderId, error: error.message });
}
