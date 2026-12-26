/**
 * Versión vigente de cada texto legal: la fecha de su último cambio. De aquí salen la
 * fecha que se ve en la página y la que queda guardada cuando alguien acepta
 * (legal_acceptances). Al cambiar un texto, cambia su fecha.
 */
export const LEGAL_VERSIONS = {
  terms: '2026-12-26',
  privacy: '2026-12-27',
  /** Frase de permiso junto al "Teléfono para alertas" (ALERT_CALL_CONSENT). */
  alert_call: '2026-12-26',
} as const;

export type LegalDocument = keyof typeof LEGAL_VERSIONS;
export type LegalLocale = 'es' | 'en';

export function legalDate(doc: LegalDocument, locale: LegalLocale): string {
  return new Date(`${LEGAL_VERSIONS[doc]}T12:00:00Z`).toLocaleDateString(locale === 'en' ? 'en-US' : 'es-US', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

export const ALERT_CALL_CONSENT: Record<LegalLocale, string> = {
  es: 'Al activar la llamada y guardar, autorizas a MENIUS a llamar a este número con mensajes automáticos grabados sobre tus pedidos y tu tablet, y confirmas que es tuyo o que su dueño está de acuerdo. No son llamadas de publicidad. Puedes desactivarlas aquí cuando quieras.',
  en: "By turning on the call and saving, you authorize MENIUS to call this number with automated, prerecorded messages about your orders and your tablet, and you confirm that it's yours or that its owner agrees. These are not marketing calls. You can turn them off here at any time.",
};
