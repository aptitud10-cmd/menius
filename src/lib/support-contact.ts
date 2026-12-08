/**
 * How a restaurant reaches MENIUS support. One place, so the landing, the public
 * pages, the Counter's Help sheet, the dashboard and emails never disagree.
 *
 * Contacto (Pedro 2026-12-08): en páginas públicas, WhatsApp sin mostrar el
 * número, con un mensaje ya escrito, y el correo hola@ (español) / hello@
 * (inglés). El número solo se muestra en el panel del dueño y en el Counter.
 * Todo @menius.app llega al mismo Gmail.
 *
 * `phoneE164` empty → no WhatsApp ni llamar (the Help sheet shows email only).
 * Digits only after the "+", e.g. "+17185550123".
 */
export type SupportLocale = 'es' | 'en';

/** Correo de contacto visible por idioma. */
export const SUPPORT_EMAIL: Record<SupportLocale, string> = {
  es: 'hola@menius.app',
  en: 'hello@menius.app',
};

/** Mensaje que el chat de WhatsApp abre ya escrito (el mismo de la landing). */
export const SUPPORT_WA_MESSAGE: Record<SupportLocale, string> = {
  es: 'Hola, vengo de menius.app y quiero saber más de MENIUS.',
  en: 'Hi, I’m on menius.app and I’d like to know more about MENIUS.',
};

/** Texto del link de WhatsApp cuando hay espacio (igual que el cierre de la landing). */
export const SUPPORT_WA_LABEL: Record<SupportLocale, string> = {
  es: 'Escríbenos por WhatsApp',
  en: 'Message us on WhatsApp',
};

export const SUPPORT_CONTACT = {
  /** Correo en español: solo para cuando no se sabe el idioma. Preferí `supportEmail(locale)`. */
  email: SUPPORT_EMAIL.es,
  phoneE164: '+13478489720',
  /** How the number is written for people, e.g. "(718) 555-0123". Solo panel y Counter. */
  phoneDisplay: '(347) 848-9720',
} as const;

/** Correo de contacto en el idioma de la pantalla. */
export function supportEmail(locale: SupportLocale = 'es'): string {
  return SUPPORT_EMAIL[locale];
}

/** wa.me link with an optional first message already typed. */
export function supportWhatsAppUrl(text?: string): string | null {
  const digits = SUPPORT_CONTACT.phoneE164.replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** wa.me con el mensaje de contacto del idioma ya escrito. */
export function supportWhatsAppLink(locale: SupportLocale = 'es'): string | null {
  return supportWhatsAppUrl(SUPPORT_WA_MESSAGE[locale]);
}
