/**
 * Single source of truth: country_code (ISO 3166-1 alpha-2) → locale config.
 * country_code on the restaurants table drives currency, timezone, phone prefix,
 * and Intl locale. Never derive these independently from each other.
 */

export interface CountryConfig {
  name: string;
  flag: string;
  currency: string;       // ISO 4217
  locale: string;         // BCP 47 for Intl formatting
  timezone: string;       // IANA tz
  phonePrefix: string;    // E.164 calling code (without +)
  menuLocale: 'es' | 'en'; // default menu language
}

export const COUNTRY_CONFIGS: Record<string, CountryConfig> = {
  MX: { name: 'México',           flag: '🇲🇽', currency: 'MXN', locale: 'es-MX', timezone: 'America/Mexico_City',                   phonePrefix: '52', menuLocale: 'es' },
  CO: { name: 'Colombia',         flag: '🇨🇴', currency: 'COP', locale: 'es-CO', timezone: 'America/Bogota',                         phonePrefix: '57', menuLocale: 'es' },
  PE: { name: 'Perú',             flag: '🇵🇪', currency: 'PEN', locale: 'es-PE', timezone: 'America/Lima',                           phonePrefix: '51', menuLocale: 'es' },
  CL: { name: 'Chile',            flag: '🇨🇱', currency: 'CLP', locale: 'es-CL', timezone: 'America/Santiago',                       phonePrefix: '56', menuLocale: 'es' },
  AR: { name: 'Argentina',        flag: '🇦🇷', currency: 'ARS', locale: 'es-AR', timezone: 'America/Argentina/Buenos_Aires',         phonePrefix: '54', menuLocale: 'es' },
  DO: { name: 'Rep. Dominicana',  flag: '🇩🇴', currency: 'DOP', locale: 'es-DO', timezone: 'America/Santo_Domingo',                  phonePrefix: '1',  menuLocale: 'es' },
  EC: { name: 'Ecuador',          flag: '🇪🇨', currency: 'USD', locale: 'es-EC', timezone: 'America/Guayaquil',                      phonePrefix: '593',menuLocale: 'es' },
  GT: { name: 'Guatemala',        flag: '🇬🇹', currency: 'GTQ', locale: 'es-GT', timezone: 'America/Guatemala',                      phonePrefix: '502',menuLocale: 'es' },
  HN: { name: 'Honduras',         flag: '🇭🇳', currency: 'HNL', locale: 'es-HN', timezone: 'America/Tegucigalpa',                    phonePrefix: '504',menuLocale: 'es' },
  SV: { name: 'El Salvador',      flag: '🇸🇻', currency: 'USD', locale: 'es-SV', timezone: 'America/El_Salvador',                    phonePrefix: '503',menuLocale: 'es' },
  NI: { name: 'Nicaragua',        flag: '🇳🇮', currency: 'NIO', locale: 'es-NI', timezone: 'America/Managua',                        phonePrefix: '505',menuLocale: 'es' },
  CR: { name: 'Costa Rica',       flag: '🇨🇷', currency: 'CRC', locale: 'es-CR', timezone: 'America/Costa_Rica',                     phonePrefix: '506',menuLocale: 'es' },
  PA: { name: 'Panamá',           flag: '🇵🇦', currency: 'PAB', locale: 'es-PA', timezone: 'America/Panama',                         phonePrefix: '507',menuLocale: 'es' },
  VE: { name: 'Venezuela',        flag: '🇻🇪', currency: 'VES', locale: 'es-VE', timezone: 'America/Caracas',                        phonePrefix: '58', menuLocale: 'es' },
  PY: { name: 'Paraguay',         flag: '🇵🇾', currency: 'PYG', locale: 'es-PY', timezone: 'America/Asuncion',                       phonePrefix: '595',menuLocale: 'es' },
  UY: { name: 'Uruguay',          flag: '🇺🇾', currency: 'UYU', locale: 'es-UY', timezone: 'America/Montevideo',                     phonePrefix: '598',menuLocale: 'es' },
  BO: { name: 'Bolivia',          flag: '🇧🇴', currency: 'BOB', locale: 'es-BO', timezone: 'America/La_Paz',                         phonePrefix: '591',menuLocale: 'es' },
  ES: { name: 'España',           flag: '🇪🇸', currency: 'EUR', locale: 'es-ES', timezone: 'Europe/Madrid',                          phonePrefix: '34', menuLocale: 'es' },
  BR: { name: 'Brasil',           flag: '🇧🇷', currency: 'BRL', locale: 'pt-BR', timezone: 'America/Sao_Paulo',                      phonePrefix: '55', menuLocale: 'es' },
  US: { name: 'United States',    flag: '🇺🇸', currency: 'USD', locale: 'en-US', timezone: 'America/New_York',                       phonePrefix: '1',  menuLocale: 'en' },
  CA: { name: 'Canada',           flag: '🇨🇦', currency: 'CAD', locale: 'en-CA', timezone: 'America/Toronto',                        phonePrefix: '1',  menuLocale: 'en' },
  GB: { name: 'United Kingdom',   flag: '🇬🇧', currency: 'GBP', locale: 'en-GB', timezone: 'Europe/London',                          phonePrefix: '44', menuLocale: 'en' },
  DE: { name: 'Deutschland',      flag: '🇩🇪', currency: 'EUR', locale: 'de-DE', timezone: 'Europe/Berlin',                          phonePrefix: '49', menuLocale: 'en' },
  FR: { name: 'France',           flag: '🇫🇷', currency: 'EUR', locale: 'fr-FR', timezone: 'Europe/Paris',                           phonePrefix: '33', menuLocale: 'en' },
  IT: { name: 'Italia',           flag: '🇮🇹', currency: 'EUR', locale: 'it-IT', timezone: 'Europe/Rome',                            phonePrefix: '39', menuLocale: 'en' },
  AU: { name: 'Australia',        flag: '🇦🇺', currency: 'AUD', locale: 'en-AU', timezone: 'Australia/Sydney',                       phonePrefix: '61', menuLocale: 'en' },
};

/** Sorted list for dropdowns — LatAm first, then others */
export const COUNTRY_CONFIG_LIST = [
  ...['MX','CO','PE','CL','AR','DO','EC','GT','HN','SV','NI','CR','PA','VE','PY','UY','BO','ES','BR'].map(
    (c) => ({ code: c, ...COUNTRY_CONFIGS[c] })
  ),
  ...['US','CA','GB','DE','FR','IT','AU'].map(
    (c) => ({ code: c, ...COUNTRY_CONFIGS[c] })
  ),
];

/** O(1) reverse map: currency code → canonical country config.
 *  USD maps to US (not EC/SV which share the currency but aren't canonical). */
const CURRENCY_TO_CONFIG: Record<string, typeof COUNTRY_CONFIG_LIST[number]> = {};
const CURRENCY_CANONICAL: Record<string, string> = { USD: 'US', EUR: 'ES' };
for (const c of COUNTRY_CONFIG_LIST) {
  if (!CURRENCY_TO_CONFIG[c.currency]) CURRENCY_TO_CONFIG[c.currency] = c;
}
for (const [currency, countryCode] of Object.entries(CURRENCY_CANONICAL)) {
  const entry = COUNTRY_CONFIG_LIST.find(c => c.code === countryCode);
  if (entry) CURRENCY_TO_CONFIG[currency] = entry;
}

/** Deduplicated currency list for dropdowns (one entry per ISO 4217 code) */
export const UNIQUE_CURRENCIES = Object.values(CURRENCY_TO_CONFIG);

/**
 * US time zones an owner can pick in Settings. COUNTRY_CONFIGS.US.timezone
 * (Eastern) stays the default when the country is chosen.
 */
export const US_TIMEZONES: readonly { tz: string; en: string; es: string }[] = [
  { tz: 'America/New_York',    en: 'Eastern',  es: 'Este' },
  { tz: 'America/Chicago',     en: 'Central',  es: 'Centro' },
  { tz: 'America/Denver',      en: 'Mountain', es: 'Montaña' },
  { tz: 'America/Phoenix',     en: 'Arizona',  es: 'Arizona' },
  { tz: 'America/Los_Angeles', en: 'Pacific',  es: 'Pacífico' },
  { tz: 'America/Anchorage',   en: 'Alaska',   es: 'Alaska' },
  { tz: 'Pacific/Honolulu',    en: 'Hawaii',   es: 'Hawái' },
];

/** Format IANA timezone string as a readable city name: "America/Buenos_Aires" → "Buenos Aires" */
export function formatTimezone(tz: string): string {
  return tz.split('/').pop()?.replace(/_/g, ' ') ?? tz;
}

// Crear un Intl.NumberFormat es caro (el menú formatea ~400 precios al cargar):
// se crea una vez por combinación y se reutiliza.
const numberFormats = new Map<string, Intl.NumberFormat>();
function cachedNumberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = numberFormats.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, options);
    numberFormats.set(key, f);
  }
  return f;
}

/** Format a monetary amount using the correct locale and symbol for a country code. */
export function formatCurrency(amount: number, countryCode: string): string {
  const config = COUNTRY_CONFIGS[countryCode];
  if (!config) return cachedNumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(amount);
  return cachedNumberFormat(config.locale, {
    style: 'currency',
    currency: config.currency,
    currencyDisplay: 'symbol',
  }).format(amount);
}

/** Format a monetary amount when only the ISO 4217 currency code is known (not the country). */
export function formatCurrencyByCode(
  amount: number,
  currencyCode: string,
  opts?: {
    maximumFractionDigits?: number;
    minimumFractionDigits?: number;
    /**
     * Idioma de la pantalla (solo el panel del dueño lo pasa). 'en' → formato
     * inglés con el símbolo corto ("€284.50", "$1,250.00"). 'es' o sin valor →
     * formato de la moneda, como siempre.
     */
    uiLocale?: 'es' | 'en';
  },
): string {
  const entry = CURRENCY_TO_CONFIG[currencyCode];
  const en = opts?.uiLocale === 'en';
  return cachedNumberFormat(en ? 'en-US' : (entry?.locale ?? 'en-US'), {
    style: 'currency',
    currency: currencyCode,
    currencyDisplay: en ? 'narrowSymbol' : 'symbol',
    ...(opts?.minimumFractionDigits !== undefined && { minimumFractionDigits: opts.minimumFractionDigits }),
    ...(opts?.maximumFractionDigits !== undefined && { maximumFractionDigits: opts.maximumFractionDigits }),
  }).format(amount);
}

/** Derive country_code from legacy currency field (best-effort for existing records) */
export function inferCountryFromCurrency(currency: string): string {
  const map: Record<string, string> = {
    MXN: 'MX', COP: 'CO', PEN: 'PE', CLP: 'CL', ARS: 'AR',
    DOP: 'DO', BRL: 'BR', GBP: 'GB', CAD: 'CA', AUD: 'AU',
    EUR: 'ES',
    USD: 'US',
  };
  return map[currency] ?? 'MX';
}
