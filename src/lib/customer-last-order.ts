/**
 * "La última vez pidió…" en el aviso de pedido nuevo del Counter (etapa 2 del
 * aviso tipo ticket, 2026-12-19). Solo fecha y nombres de platos: nunca
 * teléfono, dirección ni montos.
 */
export interface CustomerLastOrder {
  /** created_at del pedido anterior (ISO). */
  at: string;
  items: { name: string; qty: number }[];
}

/** Cuántos platos se nombran; el resto va como "+N". */
export const LAST_ORDER_MAX_NAMES = 3;

/** "2× Pancakes, Coffee +2" — el texto del pedido anterior, corto. */
export function lastOrderItemsText(items: CustomerLastOrder['items']): string {
  const shown = items.slice(0, LAST_ORDER_MAX_NAMES).map((i) => (i.qty > 1 ? `${i.qty}× ${i.name}` : i.name));
  const rest = items.length - LAST_ORDER_MAX_NAMES;
  return rest > 0 ? `${shown.join(', ')} +${rest}` : shown.join(', ');
}

/** "12 dic" / "Dec 12" (con año si no es el actual). */
export function lastOrderDate(iso: string, locale: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString([locale], { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
    .replace('.', '');
}

/** Valida lo que llega del servidor (o del pedido de la vista previa). */
export function parseLastOrder(raw: unknown): CustomerLastOrder | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.at !== 'string' || !Array.isArray(o.items)) return null;
  const items = o.items.flatMap((i): CustomerLastOrder['items'] => {
    if (!i || typeof i !== 'object') return [];
    const r = i as Record<string, unknown>;
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    const qty = Number(r.qty);
    return name ? [{ name, qty: Number.isFinite(qty) && qty > 0 ? qty : 1 }] : [];
  });
  return items.length ? { at: o.at, items } : null;
}
