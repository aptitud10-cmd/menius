/**
 * Teléfono para la llamada de aviso (Ajustes → Notificaciones). Sin dependencias:
 * lo usan el panel (navegador), la API que guarda y el cron que llama:
 * el teléfono y el idioma de la llamada.
 * Solo EE. UU./Canadá (+1): la llamada sale de un número de EE. UU.
 */

/** +1, área y central que no empiezan con 0 ni 1. Igual que el check de la base (20261223a). */
export const NANP_E164 = /^\+1[2-9]\d{2}[2-9]\d{6}$/;

/** "(212) 555-0147", "212.555.0147", "+1 212 555 0147" → "+12125550147". null = no es de EE. UU./Canadá. */
export function normalizeUsPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  const e164 = digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith('1') ? `+${digits}` : null;
  return e164 && NANP_E164.test(e164) ? e164 : null;
}

/** "+12125550147" → "(212) 555-0147". Lo que no reconoce lo devuelve igual. */
export function formatUsPhone(e164: string | null | undefined): string {
  if (!e164 || !NANP_E164.test(e164)) return e164 ?? '';
  return `(${e164.slice(2, 5)}) ${e164.slice(5, 8)}-${e164.slice(8)}`;
}

export type CallLang = 'en' | 'es';

/** Idioma de la llamada: el que eligió el dueño ("Idioma de la llamada"); si no eligió, el del menú. */
export function callLang(alertCallLocale: string | null | undefined, storeLocale: string | null | undefined): CallLang {
  if (alertCallLocale === 'es' || alertCallLocale === 'en') return alertCallLocale;
  return storeLocale === 'es' ? 'es' : 'en';
}
