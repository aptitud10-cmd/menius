import { decryptSecret, encryptSecret } from '@/lib/crypto/secrets';

/**
 * Token de Mercado Pago del restaurante (restaurants.mp_access_token): cobra y
 * reembolsa en la cuenta del dueño, así que se guarda cifrado igual que los
 * secretos de Wompi (AES-256-GCM, formato `v1:...`).
 *
 * Un valor sin el prefijo `v1:` se lee tal cual: es un token en claro escrito
 * antes del cifrado (al 2026-12-13 no había ninguno) o directo por la API.
 */
export function sealMpAccessToken(token: string): string | null {
  const t = token.trim();
  return t ? encryptSecret(t) : null;
}

/** Devuelve el token listo para el SDK, o '' si no hay. Lanza si el cifrado está roto. */
export function openMpAccessToken(stored: string | null | undefined): string {
  if (!stored) return '';
  return stored.startsWith('v1:') ? decryptSecret(stored).trim() : stored.trim();
}
