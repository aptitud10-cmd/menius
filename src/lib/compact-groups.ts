import type { ModifierGroup } from '@/types';
import { dependencyIds } from './conditional-modifiers';

/**
 * Ficha compacta (store override `compactSheetCategoryIds`): las preguntas del
 * plato como cuadritos en vez de una lista larga de botones. Todo se deriva de
 * los datos que ya existen; no hay columnas nuevas ni cambia lo que se guarda.
 *
 * - Preguntas abiertas (`asks`): lo obligatorio sin opción por defecto ("How do
 *   you want your steak?"). Van arriba, abiertas, con "Required": un cuadrito
 *   cerrado que dice "Choose" se leía como opcional (comparativa 2026-12-04).
 * - "Comes with…" (`plate`): lo que el plato ya trae y se puede cambiar
 *   (elección única con opción por defecto: home fries, white toast).
 * - Chips de quitar (`removes`): "Remove anything?" — No Peppers / No Onions,
 *   un toque, sin panel.
 * - "Make it yours" (`mine`): lo opcional (Add cheese, Add meat inside, Extra
 *   eggs…). Un grupo de una sola opción ("Make it egg whites") es un cuadrito
 *   que se prende y apaga (`toggle`); el resto abre su panel.
 *
 * Las preguntas que dependen de otra ("Cheese on your potatoes", "Which
 * dressing?") no son cuadritos propios: van dentro del panel de su raíz.
 */
export interface CompactRoot {
  group: ModifierGroup;
  /** Preguntas visibles que cuelgan de esta raíz (en cualquier nivel). */
  children: ModifierGroup[];
  kind: 'panel' | 'toggle';
}

export interface CompactPlan {
  asks: CompactRoot[];
  plate: CompactRoot[];
  removes: ModifierGroup[];
  mine: CompactRoot[];
  /** Id de cada grupo (raíz o hija) → id de su raíz. */
  rootOf: Map<string, string>;
}

/** "Remove anything?": todo gratis y todo empieza por "No …". */
export function isRemoveGroup(g: ModifierGroup): boolean {
  const options = g.options ?? [];
  return (
    g.selection_type === 'multi' &&
    !g.is_required &&
    (g.min_select ?? 0) === 0 &&
    options.length > 0 &&
    options.every((o) => Number(o.price_delta) === 0 && /^no\s/i.test(o.name.trim()))
  );
}

/** Hay que contestarla y no trae nada elegido de fábrica (punto del steak). */
export function needsAnswer(g: ModifierGroup): boolean {
  return (g.is_required || (g.min_select ?? 0) > 0) && !(g.options ?? []).some((o) => o.is_default);
}

/** Lo que el plato trae o lo que hay que contestar sí o sí. */
export function isPlateGroup(g: ModifierGroup): boolean {
  if (g.is_required || (g.min_select ?? 0) > 0) return true;
  return g.selection_type === 'single' && (g.options ?? []).some((o) => o.is_default);
}

/**
 * `visible`: los grupos que se ven ahora (visibleGroups), en el orden del plato.
 * `all`: todos, para saber de quién es cada opción aunque su grupo esté oculto.
 */
export function planCompact(visible: ModifierGroup[], all: ModifierGroup[]): CompactPlan {
  const optionOwner = new Map<string, ModifierGroup>();
  for (const g of all) for (const o of g.options ?? []) optionOwner.set(o.id, g);

  const roots = visible.filter((g) => dependencyIds(g).length === 0);
  const rootIds = new Set(roots.map((g) => g.id));
  const childrenOf = new Map<string, ModifierGroup[]>();
  const rootOf = new Map<string, string>();
  for (const r of roots) rootOf.set(r.id, r.id);

  for (const g of visible) {
    if (rootIds.has(g.id)) continue;
    // Subir por la cadena de dependencias hasta un grupo sin dependencia.
    let cur: ModifierGroup | undefined = g;
    for (let depth = 0; cur && depth < 10 && !rootIds.has(cur.id); depth++) {
      const deps = dependencyIds(cur);
      cur = deps.map((id) => optionOwner.get(id)).find((owner) => owner && visible.some((v) => v.id === owner.id));
    }
    if (!cur || !rootIds.has(cur.id)) continue;
    childrenOf.set(cur.id, [...(childrenOf.get(cur.id) ?? []), g]);
    rootOf.set(g.id, cur.id);
  }

  const plan: CompactPlan = { asks: [], plate: [], removes: [], mine: [], rootOf };
  for (const g of roots) {
    const children = childrenOf.get(g.id) ?? [];
    if (children.length === 0 && isRemoveGroup(g)) {
      plan.removes.push(g);
      continue;
    }
    const lone = (g.options?.length ?? 0) === 1 && !g.is_required && (g.min_select ?? 0) === 0;
    const root: CompactRoot = { group: g, children, kind: lone && children.length === 0 ? 'toggle' : 'panel' };
    (needsAnswer(g) ? plan.asks : isPlateGroup(g) ? plan.plate : plan.mine).push(root);
  }
  return plan;
}

/**
 * Nombre corto del cuadrito de "Your plate": "Comes with home fries. Want to
 * swap?" → "Potatoes". Sale del nombre en inglés del grupo (el que carga el
 * restaurante); si no encaja con nada, el título del grupo tal cual.
 */
const SHORT_LABELS: { re: RegExp; en: string; es: string }[] = [
  { re: /\b(fries|potato(es)?|hash ?browns?)\b/i, en: 'Potatoes', es: 'Papas' },
  { re: /\btoast\b/i, en: 'Toast', es: 'Tostada' },
  { re: /\b(bagel|bread|roll|muffin)\b/i, en: 'Bread', es: 'Pan' },
  { re: /\beggs?\b/i, en: 'Eggs', es: 'Huevos' },
  { re: /\bcheese\b/i, en: 'Cheese', es: 'Queso' },
  { re: /\bsteak\b/i, en: 'Steak', es: 'Steak' },
  { re: /\bdressing\b/i, en: 'Dressing', es: 'Aderezo' },
  { re: /\bmeat\b/i, en: 'Meat', es: 'Carne' },
  { re: /\bvegetables?\b/i, en: 'Vegetables', es: 'Vegetales' },
];

export function shortPlateLabel(groupName: string, locale: string): string | null {
  const hit = SHORT_LABELS.find((l) => l.re.test(groupName));
  if (!hit) return null;
  return locale === 'es' ? hit.es : hit.en;
}
