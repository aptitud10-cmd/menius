/**
 * Clave de una dirección para las notas de entrada (address_entry_notes):
 * "39-15 111th St, Apt 3B, Corona, NY 11368, USA" y "39-15 111TH ST apt 3b
 * corona ny 11368" son la misma puerta. Sin acentos, sin signos, sin ", USA".
 * El apartamento queda dentro a propósito: cada puerta tiene su nota.
 */
export function addressKey(address: string | null | undefined): string | null {
  if (!address) return null;
  const k = address
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+(usa|us|united states|estados unidos)$/, '')
    .slice(0, 300)
    .trim();
  return k.length >= 3 ? k : null;
}
