import type { CartItem, ModifierGroup, ModifierOption, ModifierSelection } from '@/types';
import { rebuildSelections, toSavedModifiers } from '@/lib/reorder';

/**
 * ¿Sigue valiendo esta línea del carrito con el menú de hoy? (Pedro 2026-11-28)
 *
 * El carrito vive en el teléfono: el de ayer puede traer la sopa de ayer, una
 * opción que el dueño borró o un precio viejo. Antes el cliente se enteraba al
 * tocar "Pagar" (409 MODIFIERS_CHANGED / OPTION_UNAVAILABLE). El checkout lo
 * revisa al abrir, con la misma regla que "pedir lo mismo" (rebuildSelections).
 *
 * - same:    nada que hacer.
 * - refresh: las opciones siguen, pero cambió algún precio → se reemplazan para
 *            que el total en pantalla sea el que se cobra.
 * - stale:   hay que volver a elegir (opción borrada, fuera de horario, agotada
 *            o una pregunta nueva obligatoria).
 */
export type LineCheck =
  | { kind: 'same' }
  | { kind: 'refresh'; selections: ModifierSelection[] }
  | { kind: 'stale' };

const signature = (sel: ModifierSelection[]) =>
  sel
    .filter((s) => s.selectedOptions.length > 0)
    .map((s) => `${s.group.id}:${s.selectedOptions.map((o) => `${o.id}@${Number(o.price_delta) || 0}`).sort().join(',')}`)
    .sort()
    .join('|');

export function checkCartLine(
  item: Pick<CartItem, 'modifierSelections'>,
  groups: ModifierGroup[],
  isAvailable: (o: ModifierOption) => boolean,
): LineCheck {
  const sel = item.modifierSelections ?? [];
  // Grupos viejos ("__legacy"): no hay contra qué comparar; decide el servidor.
  if (sel.some((s) => !s.group?.id || s.group.id.startsWith('__'))) return { kind: 'same' };
  const rebuilt = rebuildSelections(groups, toSavedModifiers(sel), isAvailable);
  if (!rebuilt) return { kind: 'stale' };
  return signature(rebuilt) === signature(sel) ? { kind: 'same' } : { kind: 'refresh', selections: rebuilt };
}
