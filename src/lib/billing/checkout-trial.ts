/**
 * Fin de la prueba que se le pasa a Stripe Checkout al suscribirse DURANTE la prueba.
 *
 * Stripe exige `subscription_data.trial_end` al menos 48 h en el futuro: en los
 * últimos 2 días de la prueba, mandar la fecha real hacía fallar Checkout (500).
 * Se corre a 48 h + un margen (el dueño gana menos de 2 días gratis) y Billing
 * muestra esta MISMA fecha como "primer cobro", así lo que promete es lo que pasa.
 *
 * Devuelve ms, o null si la prueba ya terminó (entonces Checkout cobra hoy).
 */
export const CHECKOUT_MIN_TRIAL_MS = 48 * 60 * 60 * 1000 + 10 * 60 * 1000;

export function checkoutTrialEndMs(trialEndIso: string | null | undefined, now: number = Date.now()): number | null {
  if (!trialEndIso) return null;
  const end = new Date(trialEndIso).getTime();
  if (!Number.isFinite(end) || end <= now) return null;
  return Math.max(end, now + CHECKOUT_MIN_TRIAL_MS);
}
