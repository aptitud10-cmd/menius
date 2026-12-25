import type { ModifierGroup, ModifierOption } from '@/types';
import { visibleGroups } from '@/lib/conditional-modifiers';

/**
 * "Add cheese" dice "Extra" del queso que el plato lleva AHORA, no del que trae la carta
 * (Pedro 2026-12-25). En la Chorizo Avocado Omelette, "Extra Pepper Jack" estaba escrito
 * fijo en la base: cambiando a American seguía diciendo "Extra Pepper Jack" y el American
 * de abajo se leía como un queso distinto. Lo mismo con el bacon de las burgers y clubs.
 *
 * Vale para cualquier plato: la pregunta que cambia algo se reconoce por su plantilla de
 * ticket ("{option} instead of Pepper Jack cheese"). Solo se tocan los nombres de los
 * agregados opcionales que no cuelgan de otra opción ("Cheese on your fries" es otra cosa)
 * y que están entre las alternativas del cambio. Precio, ids y validación no cambian.
 *
 * Lo usan la ficha (relabelGroups/relabelSelections) y las líneas de carrito y ticket
 * (extraNamer dentro de buildModLines): así dicen siempre lo mismo.
 */
type SwapGroup = Pick<ModifierGroup, 'ticket_label' | 'depends_on_option_id' | 'depends_on_option_ids'> & {
  is_required?: boolean | null;
};

const SWAP_LABEL_RE = /\binstead of\b/i;

export const isSwapGroup = (g: Pick<SwapGroup, 'ticket_label'>) => SWAP_LABEL_RE.test(g.ticket_label ?? '');

/** Agregado del plato mismo: opcional y sin depender de otra elección. */
export const isDishAddon = (g: SwapGroup) =>
  !isSwapGroup(g) && g.is_required === false && !g.depends_on_option_id && !(g.depends_on_option_ids ?? []).length;

const stripExtra = (name: string) => name.trim().replace(/^extra\s+/i, '');
/** "Extra Pepper Jack" / "Pepper Jack Cheese" → "pepper jack". */
const keyOf = (name: string) => stripExtra(name).replace(/\s+cheese$/i, '').toLowerCase();

export interface Swap {
  /** Todas las alternativas de la pregunta. */
  all: string[];
  /** Lo que el plato lleva ahora. */
  chosen: string[];
}

/** Nombre del agregado según lo que el plato lleva ahora. Sin relación con el cambio, igual. */
export function extraName(name: string, swaps: Swap[]): string {
  const key = keyOf(name);
  const related = swaps.filter((s) => s.chosen.length > 0 && s.all.some((n) => keyOf(n) === key));
  if (related.length === 0) return name;
  const base = stripExtra(name);
  return related.some((s) => s.chosen.some((n) => keyOf(n) === key)) ? `Extra ${base}` : base;
}

const ES_EXTRA_RE = /\s+extra$/i;

function relabelOption(o: ModifierOption, swaps: Swap[]): ModifierOption {
  const name = extraName(o.name, swaps);
  if (name === o.name) return o;
  const es = o.translations?.es?.name;
  if (!es) return { ...o, name };
  const base = es.replace(ES_EXTRA_RE, '');
  const esName = /^extra /i.test(name) ? `${base} extra` : base;
  return { ...o, name, translations: { ...o.translations, es: { ...o.translations?.es, name: esName } } };
}

function swapsOf(groups: ModifierGroup[], selections: Record<string, ModifierOption[]>): Swap[] {
  if (!groups.some(isSwapGroup)) return [];
  // Una pregunta escondida no cambia nada del plato.
  return visibleGroups(groups, selections)
    .filter(isSwapGroup)
    .map((g) => ({ all: g.options.map((o) => o.name), chosen: (selections[g.id] ?? []).map((o) => o.name) }));
}

/** Los grupos con los agregados renombrados. Devuelve el mismo array si nada cambia. */
export function relabelGroups(
  groups: ModifierGroup[],
  selections: Record<string, ModifierOption[]>,
): ModifierGroup[] {
  const swaps = swapsOf(groups, selections);
  if (swaps.length === 0) return groups;
  let changed = false;
  const out = groups.map((g) => {
    if (!isDishAddon(g)) return g;
    const options = g.options.map((o) => relabelOption(o, swaps));
    if (options.every((o, i) => o === g.options[i])) return g;
    changed = true;
    return { ...g, options };
  });
  return changed ? out : groups;
}

/** Lo ya elegido, con el mismo nombre que se ve en la lista. */
export function relabelSelections(
  groups: ModifierGroup[],
  selections: Record<string, ModifierOption[]>,
): Record<string, ModifierOption[]> {
  const swaps = swapsOf(groups, selections);
  if (swaps.length === 0) return selections;
  let out = selections;
  for (const g of groups) {
    const picked = selections[g.id];
    if (!picked?.length || !isDishAddon(g)) continue;
    const next = picked.map((o) => relabelOption(o, swaps));
    if (next.some((o, i) => o !== picked[i])) out = { ...out, [g.id]: next };
  }
  return out;
}
