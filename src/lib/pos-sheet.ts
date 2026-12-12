import type { ModifierGroup } from '@/types';
import { dependencyIds } from './conditional-modifiers';

/**
 * Ficha "como el POS" (store override `posSheetAll` / `posSheetProductIds`;
 * piloto Buccaneer 2026-12-05, todo el menú desde 2026-12-06). En el POS del diner un plato se marca con lo básico (punto de
 * los huevos, la carne, el side) y todo lo demás sale de una pantalla de
 * Add-ons con precio. Acá igual, derivado de los datos que ya existen:
 *
 * - `basics`: lo que hay que contestar o lo que el plato trae y se puede
 *   cambiar (obligatorio, mínimo > 0, o con opción por defecto), lo gratis
 *   opcional (Syrup, "Toasted?"), y lo que cuelga de algo básico sin costo
 *   ("Bacon: how crispy?", "Which dressing?").
 * - `addons`: lo opcional con precio, cada uno con las preguntas que cuelgan
 *   de él ("Add eggs" → "How do you want your eggs?"). Lo que tiene precio y
 *   cuelga de algo básico también va acá ("Cheese on your potatoes"): es un
 *   agregado, no parte del plato — y así el cheddar deja de terminar en las
 *   papas por estar antes que "Add cheese".
 * - `sideIds`: "Side of meat on its own plate?" y sus preguntas: es un plato
 *   aparte, el mismo que está en el botón Sides al mismo precio.
 *
 * Solo cambia el dibujo: selección, precio, validación y ticket son los mismos.
 */
export interface PosAddon {
  group: ModifierGroup;
  /** Preguntas visibles que cuelgan de este agregado (en cualquier nivel). */
  children: ModifierGroup[];
}

export interface PosPlan {
  basics: ModifierGroup[];
  addons: PosAddon[];
  /** Lo gratis opcional que en los datos va después de los agregados ("Syrup",
   *  "Powdered sugar"): se dibuja debajo de Add-ons (Pedro, 2026-12-08). */
  tail: ModifierGroup[];
  sideIds: Set<string>;
  /** Id de cada grupo de los agregados (raíz o hija) → id de su raíz. */
  addonRootOf: Map<string, string>;
  /** Grupos de los que cuelga alguna pregunta (aunque hoy no se vea): una fila de
   *  Add-ons así se abre como lista, nunca es un checkbox suelto que al marcarlo
   *  escondería la pregunta nueva. */
  withDependents: Set<string>;
}

type Bucket = 'basic' | 'addon' | 'side';

const hasDefault = (g: ModifierGroup) => (g.options ?? []).some((o) => o.is_default);
/** Con precio: la mayoría de sus opciones cuesta. "Add a topping" (5 pagas + Whipped
 *  Cream gratis) es un agregado; "Choose your cheese (1 included)" (5 gratis + Feta
 *  +$1.35) es parte del plato y no va a Add-ons como "from +$1.35". */
const isPaid = (g: ModifierGroup) => {
  const opts = g.options ?? [];
  const paid = opts.filter((o) => Number(o.price_delta) > 0).length;
  return paid > 0 && paid * 2 >= opts.length;
};
const mustAnswer = (g: ModifierGroup) => g.is_required || (g.min_select ?? 0) > 0;

export function isSideOfMeatGroup(g: Pick<ModifierGroup, 'name'>): boolean {
  return /\bside of meat\b/i.test(g.name);
}

/** Lo que el plato pregunta sí o sí o trae de fábrica. */
export function isPlateGroup(g: ModifierGroup): boolean {
  return mustAnswer(g) || hasDefault(g);
}

/** Una sola respuesta: se pliega en una línea al contestarla. */
export function isFoldable(g: ModifierGroup): boolean {
  return g.selection_type === 'single' || g.max_select <= 1;
}

/**
 * "Remove anything?" / "Hold the lettuce or tomato?": opcional, gratis y todo
 * "No …". En la ficha POS van juntos en una línea "Ingredients" (Pedro, 2026-12-05/06):
 * casi nadie los toca y abiertos eran la mitad de una burger.
 */
export function isRemovalGroup(g: ModifierGroup): boolean {
  const opts = g.options ?? [];
  return (
    !mustAnswer(g) &&
    opts.length > 0 &&
    opts.every((o) => Number(o.price_delta) === 0 && /^(no|sin|without|hold)\b/i.test(o.name))
  );
}

/**
 * "Comes with fried onions. Want to change?" sin opción por defecto (lo que trae
 * no es una opción: solo Raw Onion / No Onion). Se pliega igual que las papas,
 * con lo que el plato trae escrito en la pregunta.
 */
export function isAsItComesGroup(g: ModifierGroup): boolean {
  return !mustAnswer(g) && !hasDefault(g) && !isPaid(g) && isFoldable(g) && /^comes with\b/i.test(g.name);
}

/** "Viene con cebolla frita. ¿Quieres cambiarla?" → "Cebolla frita". */
export function asItComesLabel(title: string): string | null {
  const m = /^(?:comes with|viene con)\s+([^.?]+)/i.exec(title.trim());
  if (!m) return null;
  const what = m[1].trim();
  return what.charAt(0).toUpperCase() + what.slice(1);
}

/**
 * `visible`: los grupos que se ven ahora, en el orden del plato (sin el
 * buscador). `all`: todos, para saber de qué grupo es cada opción aunque su
 * grupo esté oculto.
 */
export function planPosSheet(visible: ModifierGroup[], all: ModifierGroup[]): PosPlan {
  const ownerOf = new Map<string, ModifierGroup>();
  for (const g of all) for (const o of g.options ?? []) ownerOf.set(o.id, g);

  const bucket = new Map<string, Bucket>();
  const rootOf = new Map<string, string>();
  /** Agregados de un acompañante ("Cheese on your potatoes", "Cream cheese on your bagel"). */
  const onSide = new Set<string>();
  const bucketOf = (g: ModifierGroup, depth = 0): Bucket => {
    const known = bucket.get(g.id);
    if (known) return known;
    let b: Bucket;
    const parents = dependencyIds(g)
      .map((id) => ownerOf.get(id))
      .filter((p, i, all): p is ModifierGroup => !!p && p.id !== g.id && all.indexOf(p) === i);
    if (isSideOfMeatGroup(g)) b = 'side';
    else if (parents.length === 0 || depth > 10) b = isPlateGroup(g) || !isPaid(g) ? 'basic' : 'addon';
    else {
      const pbs = parents.map((p) => [p, bucketOf(p, depth + 1)] as const);
      const addonParent = pbs.find(([, pb]) => pb === 'addon')?.[0];
      if (addonParent) {
        // Va con su agregado: "Cheese on your eggs" dentro de "Add eggs".
        b = 'addon';
        rootOf.set(g.id, rootOf.get(addonParent.id) ?? addonParent.id);
      } else if (pbs.every(([, pb]) => pb === 'side')) b = 'side';
      // Cuelga de algo básico (aunque también de un "side of meat"): se ve en la ficha.
      else {
        b = isPaid(g) && !isPlateGroup(g) ? 'addon' : 'basic';
        if (b === 'addon') onSide.add(g.id);
      }
    }
    if (b === 'addon' && !rootOf.has(g.id)) rootOf.set(g.id, g.id);
    bucket.set(g.id, b);
    return b;
  };

  const withDependents = new Set<string>();
  for (const g of all) {
    for (const id of dependencyIds(g)) {
      const owner = ownerOf.get(id);
      if (owner && owner.id !== g.id) withDependents.add(owner.id);
    }
  }
  const plan: PosPlan = {
    basics: [],
    addons: [],
    tail: [],
    sideIds: new Set(),
    addonRootOf: new Map(),
    withDependents,
  };
  const addonById = new Map<string, PosAddon>();
  for (const g of visible) {
    const b = bucketOf(g);
    if (b === 'side') plan.sideIds.add(g.id);
    else if (b === 'basic') plan.basics.push(g);
  }
  for (const g of visible) {
    if (bucket.get(g.id) !== 'addon') continue;
    const root = rootOf.get(g.id) ?? g.id;
    plan.addonRootOf.set(g.id, root);
    if (root === g.id) {
      const entry = { group: g, children: [] };
      addonById.set(g.id, entry);
      plan.addons.push(entry);
    }
  }
  for (const g of visible) {
    const root = plan.addonRootOf.get(g.id);
    if (!root || root === g.id) continue;
    const entry = addonById.get(root);
    if (entry) entry.children.push(g);
    else {
      // Su raíz no se ve (no debería pasar): que no quede una pregunta activa sin dibujar.
      plan.addonRootOf.set(g.id, g.id);
      const own = { group: g, children: [] };
      addonById.set(g.id, own);
      plan.addons.push(own);
    }
  }
  // French toast, pancakes y waffles: huevos y carne primero, syrup y azúcar al final
  // (Pedro, 2026-12-08). Lo gratis opcional que en los datos va después del primer
  // agregado baja debajo de Add-ons. Lo del plato ("Comes with onions…", lo que hay
  // que contestar, "Remove anything?") y lo que tiene preguntas colgando se queda arriba.
  const firstAddon = visible.findIndex((g) => bucket.get(g.id) === 'addon');
  if (firstAddon >= 0) {
    const toTail = (g: ModifierGroup) =>
      visible.indexOf(g) > firstAddon &&
      !isPlateGroup(g) &&
      !isPaid(g) &&
      !isRemovalGroup(g) &&
      !isAsItComesGroup(g) &&
      dependencyIds(g).length === 0 &&
      !withDependents.has(g.id);
    plan.tail = plan.basics.filter(toTail);
    plan.basics = plan.basics.filter((g) => !toTail(g));
  }
  // Orden de Add-ons: primero lo del plato ("Add cheese", "Extra eggs"), después lo de
  // los acompañantes, al final lo que es otro plato (pancake, lo que va después del
  // "side of meat"). En los datos el queso de las papas va pegado a las papas (así sale
  // en el ticket); tal cual, en una omelette quedaba antes que "Add cheese" (Pedro, 2026-12-07).
  const firstSide = visible.findIndex((g) => bucket.get(g.id) === 'side');
  const isOtherPlate = (g: ModifierGroup) =>
    (firstSide >= 0 && visible.indexOf(g) > firstSide) || /\b(pancakes?|french toast|waffles?)\b/i.test(g.name);
  const rank = (a: PosAddon) => (onSide.has(a.group.id) ? 1 : isOtherPlate(a.group) ? 2 : 0);
  plan.addons = plan.addons
    .map((a, i) => [a, i] as const)
    .sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j)
    .map(([a]) => a);
  // "Ingredients · As it comes" va al final de lo básico, justo antes de Add-ons: arriba
  // de todo tapaba lo que hay que elegir (Pedro, 2026-12-12). Sin cambiar el orden entre ellos.
  plan.basics = [...plan.basics.filter((g) => !isRemovalGroup(g)), ...plan.basics.filter(isRemovalGroup)];
  return plan;
}

/**
 * Nombre corto de la línea plegada: "Comes with home fries. Want to swap?" →
 * "Potatoes" (lo elegido puede ya no ser home fries). Sale del nombre en
 * inglés del grupo; si no encaja con nada, el título del grupo tal cual.
 */
const SHORT_LABELS: { re: RegExp; en: string; es: string }[] = [
  // Antes que "potato": en las cenas es la guarnición entera, no la papa
  // ("Potato & vegetable, linguine or rice?", "Linguine, penne, fettuccine, rice or potato…").
  { re: /\b(linguine|penne|fettuccine)\b[^?]*\b(rice|potato)/i, en: 'Side', es: 'Acompañante' },
  // Antes que "bagel": lo que se cambia es la mermelada o la mantequilla, no el pan.
  { re: /^jelly\b/i, en: 'Jelly', es: 'Mermelada' },
  { re: /^comes with butter\b/i, en: 'Butter', es: 'Mantequilla' },
  { re: /^comes with [^.]*\bcheese\b/i, en: 'Cheese', es: 'Queso' },
  // Avocado toast (ensalada o fruta) y Fettuccine Alfredo (camarones o pollo), 2026-12-06.
  { re: /^comes with a house salad\b/i, en: 'Salad', es: 'Ensalada' },
  { re: /^comes with shrimp\b/i, en: 'Protein', es: 'Proteína' },
  // "Comes with pork bacon & sausage. Want turkey?" (Lumberjack y deluxe, 2026-12-06).
  { re: /^comes with (pork )?(bacon|sausage|ham)\b/i, en: 'Meat', es: 'Carne' },
  { re: /^comes with [^.]*\bonions?\b/i, en: 'Onions', es: 'Cebolla' },
  { re: /^how do you want (it cooked|your steak)\b/i, en: 'Cooked', es: 'Punto' },
  { re: /\bshrimp\?$/i, en: 'Shrimp', es: 'Camarones' },
  // "Style" no lo dice nadie en un diner (Pedro, 2026-12-11): las palabras de la carta.
  { re: /^regular or deluxe\b/i, en: 'Regular or Deluxe', es: 'Regular o Deluxe' },
  { re: /^which sauce\b/i, en: 'Sauce', es: 'Salsa' },
  { re: /\b(fries|potato(es)?|hash ?browns?)\b/i, en: 'Potatoes', es: 'Papas' },
  { re: /\btoast\b/i, en: 'Toast', es: 'Tostada' },
  { re: /\b(bagel|bread|roll|muffin)\b/i, en: 'Bread', es: 'Pan' },
  { re: /^how do you want your eggs\b/i, en: 'Eggs', es: 'Huevos' },
  { re: /^which meat\b/i, en: 'Meat', es: 'Carne' },
  { re: /\bdressing\b/i, en: 'Dressing', es: 'Aderezo' },
];

export function shortGroupLabel(groupName: string, locale: string): string | null {
  const hit = SHORT_LABELS.find((l) => l.re.test(groupName));
  if (!hit) return null;
  return locale === 'es' ? hit.es : hit.en;
}

/**
 * Preguntas que, contestadas, van dentro de la tarjeta de la pregunta de la que cuelgan
 * (Pedro, 2026-12-09: "Side · Potato & Vegetable", "Potatoes · Mashed Potatoes" y
 * "Which vegetable? · Corn" eran tres tarjetas para decir una papa y un vegetal).
 * Devuelve id de la pregunta → sus preguntas hijas entre `basics`. No se juntan las
 * "Comes with … Want to swap?" (las papas del Deluxe tienen su propia tarjeta y su
 * "Change") ni lo que se dibuja en "Ingredients" (`skip`).
 */
export function posFoldKids(basics: ModifierGroup[], skip: Set<string> = new Set()): Map<string, ModifierGroup[]> {
  const ownerOf = new Map<string, ModifierGroup>();
  for (const g of basics) for (const o of g.options ?? []) ownerOf.set(o.id, g);
  const kids = new Map<string, ModifierGroup[]>();
  for (const g of basics) {
    if (skip.has(g.id) || /^\s*(comes with|viene con)\b/i.test(g.name) || isRemovalGroup(g)) continue;
    const parent = dependencyIds(g).map((id) => ownerOf.get(id)).find((p) => p && p.id !== g.id && !skip.has(p.id));
    if (!parent) continue;
    kids.set(parent.id, [...(kids.get(parent.id) ?? []), g]);
  }
  return kids;
}

const STOP_WORDS = new Set(['and', 'or', 'with', 'y', 'o', 'con', 'the', 'a', 'of']);
const stem = (w: string) => w.toLowerCase().replace(/(oes|es|s)$/, (m) => (m === 'oes' ? 'o' : ''));
const words = (s: string) => (s.toLowerCase().match(/\p{L}+/gu) ?? []).filter((w) => !STOP_WORDS.has(w)).map(stem);

export interface FoldPart {
  /** Nombre del grupo en el idioma base (para ver qué pregunta). */
  groupName: string;
  /** Lo elegido, ya en el idioma del cliente ("Italian"). */
  answer: string;
}

/**
 * Lo que dice la tarjeta juntada:
 *   Potato & Vegetable + Which potato? Mashed Potatoes + Which vegetable? Corn → "Mashed Potatoes & Corn"
 *   Soup + Which soup? Chicken Soup                                       → "Chicken Soup"
 *   Tossed Salad + Which dressing? Italian                                → "Tossed Salad, Italian dressing"
 *   Bacon + Bacon: how crispy? Crispy                                     → "Bacon, Crispy"
 * Si las preguntas hijas ("Which potato?", "Which vegetable?") nombran todo lo que dice
 * la opción elegida, la opción sobra: es solo la puerta a esas preguntas.
 */
export function foldedAnswer(
  parentOption: string,
  parentAnswer: string,
  parts: FoldPart[],
  locale: string,
): string {
  // Solo "Which potato?" / "Which soup?": la pregunta entera es el nombre de la cosa.
  // "Which sauce for your linguine?" nombra al linguine pero no lo reemplaza.
  const asked = new Set(parts.flatMap((p) => words(/^\s*which\s+(\p{L}+(?:\s+\p{L}+)?)\?\s*$/iu.exec(p.groupName)?.[1] ?? '')));
  const own = words(parentOption.split(' — ')[0]);
  const covered = own.length > 0 && own.every((w) => asked.has(w));
  if (covered) {
    const answers = parts.map((p) => p.answer);
    return answers.length <= 2 ? answers.join(' & ') : `${answers.slice(0, -1).join(', ')} & ${answers[answers.length - 1]}`;
  }
  const named = parts.map(({ groupName, answer }) => {
    // "Italian" solo no dice qué es: "Italian dressing".
    const label = shortGroupLabel(groupName, locale);
    if (!label || !/^(Dressing|Aderezo|Sauce|Salsa)$/.test(label)) return answer;
    if (answer.toLowerCase().includes(label.toLowerCase())) return answer;
    return locale === 'es' ? `${label.toLowerCase()} ${answer}` : `${answer} ${label.toLowerCase()}`;
  });
  return [parentAnswer, ...named].join(', ');
}
