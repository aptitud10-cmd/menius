/**
 * Las opciones elegidas de un plato, escritas como se dicen en la cocina: una línea por
 * cosa, cada una con su precio (Pedro 2026-11-13).
 *
 *   Eggs: Over Hard
 *     with Swiss cheese        $1.50
 *   Sweet Potato Fries         $1.50
 *     with Mozzarella cheese   $1.50
 *   Side Bacon / Crispy        $7.95
 *
 * Antes cada lugar listaba solo el nombre de la opción ("Swiss · Mozzarella · Crispy ·
 * Split") y nadie sabía dónde iba cada cosa. Cada grupo dice cómo se escribe:
 *   ticket_label  — plantilla con {option} ("with {option} cheese"). Vacía = el nombre tal cual.
 *   ticket_layout — 'line' | 'indent' | 'inline' (se pega a la opción de la que depende;
 *                   si no depende de nada, al nombre del plato: "Cheeseburger Deluxe")
 *                   | 'plate' (va en su propio plato: para el personal es un artículo aparte,
 *                   "1 Side of Bacon", igual que si se pidiera suelto — ver splitPlates)
 *                   | 'cook' (la cocción de una carne, en su línea debajo de la carne:
 *                   "Side of Bacon" / "Crispy"; la estándar, Regular, no se escribe). Pedro 2026-11-28.
 *                   | 'name' (la elección ES el nombre en el ticket: "Sodas — Pepsi, Sprite & more"
 *                   + Orange Soda → "Orange Soda"; con plantilla, "{option} Milk Shake"). 2026-11-28.
 * Un grupo condicional (depends_on_option_id) siempre va debajo de la opción que lo abre.
 *
 * Lo usan el carrito y el checkout (con los grupos del producto) y /api/orders, que guarda
 * el resultado en order_items.modifier_lines para el Counter y el ticket.
 */
import type { ModifierSelection } from '@/types';
import { dependencyIds } from '@/lib/conditional-modifiers';
import { extraName, isDishAddon, isSwapGroup } from '@/lib/extra-of-chosen';

export interface ModLine {
  text: string;
  /** Recargo por unidad (0 = no se muestra precio). */
  price: number;
  indent: boolean;
  /** Va pegada al nombre del plato ("Cheeseburger" + "Deluxe"), no como línea. */
  title?: boolean;
  /**
   * Sale de una pregunta opcional (bacon extra, pan, queso). El carrito y el checkout muestran
   * el recargo solo de estas; en "elegí uno" (tamaño, estilo) el precio es parte de la elección
   * y se ve en el total del plato (Pedro 2026-11-22). Cocina y ticket muestran todos.
   */
  addon?: boolean;
  /**
   * La opción elegida de una pregunta cuyas alternativas están en el nombre del plato
   * ("Pastrami or Corned Beef Omelette" → Pastrami). withTitle la usa para nombrar el
   * plato por lo que se pidió ("Pastrami Omelette") en vez de dejarla como línea chica.
   */
  choice?: { option: string; of: string[] };
  /**
   * Va en su propio plato (ticket_layout 'plate'): el ticket, el Counter y la cocina lo
   * muestran como artículo aparte ("1 Side of Bacon"). El cliente lo sigue viendo dentro
   * del plato donde lo eligió.
   */
  plate?: boolean;
  /** Con title: reemplaza el nombre del plato en vez de sumarse (ticket_layout 'name'). */
  rename?: boolean;
  /**
   * Se resalta en el ticket impreso: cómo van los huevos ("Eggs: Scrambled", "Add 2 Eggs /
   * Eggs: Scrambled") y la carne agregada que tiene su pregunta de punto ("Add Bacon / Crispy").
   * El punto suelto (steak "Medium Well", "Side of Sausage" → "Split") no (Pedro 2026-12-16).
   */
  key?: boolean;
}

export interface LineGroup {
  id: string;
  name: string;
  sort_order?: number | null;
  depends_on_option_id?: string | null;
  depends_on_option_ids?: string[] | null;
  ticket_label?: string | null;
  ticket_layout?: string | null;
  is_required?: boolean | null;
}

export interface LineOption {
  id: string;
  name: string;
  price_delta?: number | string | null;
  is_default?: boolean | null;
}

export interface LineSelection {
  group: LineGroup;
  options: LineOption[];
  /** Todas las opciones de la pregunta (no solo las elegidas), para ver si el nombre del plato las lista. */
  allOptions?: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** "with {option} cheese" + "Swiss" → "with Swiss cheese". Sin plantilla, el nombre tal cual. */
export function renderTicketLabel(template: string | null | undefined, rawOption: string): string {
  // "Deluxe — lettuce, tomato & choice of side": lo que va después de " — " le explica
  // la opción al cliente en el botón; la cocina solo necesita "Deluxe".
  const option = rawOption.split(' — ')[0].trim() || rawOption;
  const t = template?.trim();
  if (!t) return option;
  // "No Cheese" en "{option} instead of Cheddar cheese": en la cocina se lee "No Cheese".
  if (/^no\s/i.test(option) && /\binstead of\b/i.test(t)) return option;
  const parts = t.split('{option}');
  if (parts.length === 1) return `${t} ${option}`;
  if (parts.length > 2) return parts.join(option);
  // Sin repetir la palabra: "Green Tea" + "{option} Tea" → "Green Tea" (no "Green Tea Tea");
  // "Cream Cheese" + "with {option} cheese" → "with Cream Cheese".
  let after = parts[1];
  const next = /^\s+(\S+)/.exec(after);
  const last = option.split(/\s+/).pop() ?? '';
  if (next && next[1].toLowerCase() === last.toLowerCase()) after = after.slice(next[0].length);
  return parts[0] + option + after;
}

interface Node {
  text: string;
  price: number;
  indent: boolean;
  addon?: boolean;
  plate?: boolean;
  rename?: boolean;
  key?: boolean;
  children: Node[];
  choice?: ModLine['choice'];
  /** Lo que el plato ya trae y no se cambió: no se escribe (salvo que algo cuelgue de ella). */
  hidden?: boolean;
  /** Dónde va en el ticket (ver kitchenStage). */
  rank?: Rank;
  /** Reemplaza el acompañante que trae el plato: "Fruit Salad instead of home fries". */
  swapFor?: string;
}

/** La cocción estándar de una carne ("Regular") no se escribe en la cocina. */
const isStandardCook = (option: string) => /^regular$/i.test(option.trim());

/**
 * Qué se resalta en el ticket (ModLine.key). Se reconoce por las opciones de la pregunta,
 * no por el nombre del plato: así sirve para los platos nuevos.
 *   - Huevos: todas las opciones son estilos de huevo ("How do you want your eggs?").
 *   - Punto de una carne: todas son puntos de bacon/sausage (Regular, Crispy, Split…). Las
 *     del steak (Medium Rare…) no entran: la sauce de las wings (Mild/Medium) tampoco.
 */
const EGG_STYLE_RE = /^(over (easy|medium|hard|well)|poached|scrambled( soft| well done)?|sunny side up|fried|basted|(soft |hard )?boiled)$/i;
const MEAT_COOK_RE = /^(regular|crispy|extra crispy|soft|split|well done)$/i;
const optionNames = (s: LineSelection) => (s.allOptions?.length ? s.allOptions : s.options.map((o) => o.name)).map((n) => n.trim());
const isEggStyleGroup = (s: LineSelection) => optionNames(s).every((n) => EGG_STYLE_RE.test(n));
const isMeatCookGroup = (s: LineSelection) => {
  const names = optionNames(s);
  return names.every((n) => MEAT_COOK_RE.test(n)) && names.some((n) => !isStandardCook(n));
};

/**
 * "Comes with American cheese. Want to swap?" + American (la que ya venía) = no cambió
 * nada, y en el ticket salía "Cheese: American" / "Meat: Bacon" en la Bacon Cheeseburger
 * como si fuera un pedido especial (ORD-261202-006). Lo mismo con los acompañamientos
 * (French Fries del Deluxe, Home Fries y White Toast de los huevos): el ticket muestra solo
 * lo distinto del plato estándar (Pedro 2026-12-02). Solo en las preguntas "Comes with…",
 * no en las de elegir sin estándar ("Soup or salad?", "Which dressing?", los huevos).
 */
const SWAP_GROUP_RE = /^\s*(comes with|viene con)\b/i;
const isUnchangedStandard = (group: LineGroup, o: LineOption) =>
  SWAP_GROUP_RE.test(group.name) && o.is_default === true && !(Number(o.price_delta) > 0);

/**
 * El orden del ticket = el orden en que la cocina arma el plato (Pedro 2026-12-08: "si un
 * plato lleva queso, que no diga queso bien abajo sino justo debajo"):
 *   0. cómo va el plato: la carne y su punto, los huevos (con su queso, huevos extra y
 *      egg whites pegados debajo), el pan del sandwich, el queso que trae
 *   1. lo que va dentro o encima: agregados, vegetales, lo que se quita
 *   2. los acompañamientos: sopa o ensalada, después la papa, después el pan
 *   3. lo que va aparte: pancake o French toast, la carne en su propio plato
 * Lo que no se reconoce queda como antes: lo obligatorio en 0 y lo opcional en 1.
 * Dentro de cada parte manda el orden del menú.
 */
const SOUP_SALAD_RE = /\bsoup\b.*\bsalad\b|\bsalad\b.*\bsoup\b|\bcomes with a house salad\b|\bsopa\b.*\bensalada\b|\bensalada\b.*\bsopa\b/i;
const POTATO_RE = /\b(fries|potato(es)?|hash browns?|grits|rice|linguine|penne|fettuccine|papas?|arroz)\b/i;
const BREAD_SIDE_RE = /\bcomes with (?:a |an )?(?:[\w-]+ )?(?:toast|bagel)\b|^\s*which toast\b|^\s*add bread\b/i;
const APART_RE = /\bpancakes?\b|\bfrench toast\b|\bside of\b/i;
const EGGS_RE = /\beggs?\b|\bhuevos?\b/i;
/** "Cheese on your eggs" → "eggs": lo que dice la pregunta sobre qué va. */
const SUBJECT_RE = /\b(?:on|in) (?:your |the )?([\p{L}]+)/iu;

type Rank = number[];
const compareRank = (a: Rank, b: Rank) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

/**
 * "Comes with home fries. Want to swap?" + Fruit Salad: en el ticket salía "Fruit Salad"
 * y el de la barra no sabía si iba en lugar de las papas o además (Pedro 2026-12-09).
 * Pasa con los acompañantes (papas, ensalada de la casa), no con el pan ni el queso:
 * "Rye Toast" o "Cheese: Swiss" no se leen como algo de más. Devuelve "home fries".
 */
function swappedSide(g: LineGroup): string | null {
  const m = /^\s*(?:comes with|viene con)\s+(?:an?\s+|una?\s+)?([^.?]+?)\s*[.?]/i.exec(g.name);
  if (!m) return null;
  if (!SOUP_SALAD_RE.test(g.name) && !POTATO_RE.test(m[1])) return null;
  return m[1].trim();
}

function kitchenStage(g: LineGroup): [number, number] {
  if (g.ticket_layout === 'plate' || APART_RE.test(g.name)) return [3, 0];
  if (SOUP_SALAD_RE.test(g.name)) return [2, 0];
  if (POTATO_RE.test(g.name)) return [2, 1];
  if (BREAD_SIDE_RE.test(g.name)) return [2, 2];
  // Egg whites / huevo extra en un plato sin pregunta de huevos (omelette): cambia la base,
  // va arriba. Con pregunta de huevos se pegan debajo de ella (anchorFor).
  if (EGGS_RE.test(g.name)) return [0, 0];
  return [g.is_required === false ? 1 : 0, 0];
}

export function buildModLines(selections: LineSelection[]): ModLine[] {
  // "Add Extra American" cuando el plato lleva American ahora (ver extra-of-chosen).
  const swaps = selections
    .filter((s) => isSwapGroup(s.group) && s.options.length > 0)
    .map((s) => ({ all: optionNames(s), chosen: s.options.map((o) => o.name) }));
  const chosen = selections
    .filter((s) => s.options.length > 0)
    .map((s) => (swaps.length > 0 && isDishAddon(s.group)
      ? { ...s, options: s.options.map((o) => ({ ...o, name: extraName(o.name, swaps) })) }
      : s));
  const isConditional = (s: LineSelection) => dependencyIds(s.group).length > 0;
  const top = chosen.filter((s) => !isConditional(s));

  // Lo que la pregunta dice que es de otra cosa ("Cheese on your eggs", "Extra eggs") va
  // pegado debajo de esa cosa, no donde caiga por el orden del menú: en el Two Eggs with
  // Meat el queso salía debajo de "Add 1 Egg (3 total)" (ORD del 2026-12-05).
  const subjectMatches = (s: LineSelection, word: RegExp) =>
    word.test(s.group.name) || s.options.some((o) => word.test(o.name));
  const anchorFor = (sel: LineSelection): LineSelection | undefined => {
    let word: RegExp | null = null;
    if (sel.group.ticket_layout === 'indent') {
      const m = SUBJECT_RE.exec(sel.group.name);
      if (m) {
        const stem = m[1].toLowerCase().replace(/(es|s)$/, '');
        word = new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)?\\b`, 'iu');
      }
    } else if (sel.group.is_required === false && EGGS_RE.test(sel.group.name)) {
      word = EGGS_RE; // huevos extra, egg whites: debajo de los huevos del plato
    }
    if (!word) return undefined;
    const others = top.filter((s) => s !== sel && s.group.ticket_layout !== 'indent');
    const pool = sel.group.ticket_layout === 'indent' ? others : others.filter((s) => s.group.is_required !== false);
    return pool.find((s) => s.group.is_required !== false && subjectMatches(s, word as RegExp))
      ?? pool.find((s) => subjectMatches(s, word as RegExp));
  };

  const ownRank = (s: LineSelection): Rank => [...kitchenStage(s.group), s.group.sort_order ?? 0, 0, s.group.sort_order ?? 0];
  const anchorOf = new Map<LineSelection, LineSelection>();
  const rankOf = new Map<LineSelection, Rank>();
  for (const s of chosen) {
    const a = isConditional(s) ? undefined : anchorFor(s);
    if (a) {
      anchorOf.set(s, a);
      const r = ownRank(a);
      rankOf.set(s, [r[0], r[1], r[2], s.group.ticket_layout === 'indent' ? 1 : 2, s.group.sort_order ?? 0]);
    } else rankOf.set(s, ownRank(s));
  }
  const sorted = [...chosen].sort((a, b) => compareRank(rankOf.get(a) as Rank, rankOf.get(b) as Rank));

  const roots: Node[] = [];
  const titles: Node[] = [];
  const nodeByOption = new Map<string, Node>();

  const place = (sel: LineSelection, parent: Node | null, top = false) => {
    const rank = rankOf.get(sel);
    const layout = sel.group.ticket_layout ?? 'line';
    const addon = sel.group.is_required === false;
    const eggs = isEggStyleGroup(sel);
    const cookPoint = isMeatCookGroup(sel);
    for (const o of sel.options) {
      const text = renderTicketLabel(sel.group.ticket_label, o.name);
      const price = Number(o.price_delta) || 0;
      // Cocción de una carne: en su propia línea, debajo de la carne ("1 Side of Bacon" /
      // "Crispy"). El nombre queda corto y siempre igual (la cocina lo cuenta junto en All
      // Day) y la cocción se lee como cualquier otra opción. Regular no se escribe; si
      // tuviera recargo, el recargo igual se suma. Pedro 2026-11-28.
      if (layout === 'cook' && (parent || top)) {
        if (isStandardCook(o.name)) {
          if (parent) {
            parent.price = round2(parent.price + price);
            nodeByOption.set(o.id, parent);
          } else if (price > 0) {
            const node: Node = { text: '', price, indent: false, children: [] };
            titles.push(node);
            nodeByOption.set(o.id, node);
          }
          continue;
        }
        const node: Node = { text, price, indent: false, ...(addon && price > 0 ? { addon: true } : {}), rank, children: [] };
        (parent ? parent.children : roots).push(node);
        nodeByOption.set(o.id, node);
        continue;
      }
      // La elección es el nombre: "Orange Soda" en vez de "Sodas — Pepsi, Sprite & more".
      if (top && layout === 'name') {
        // Lo de siempre sin cambiar no renombra: "BLT", no "Pork Bacon BLT"; con Turkey
        // Bacon sí, "Turkey Bacon BLT" (Pedro 2026-12-07).
        if (isUnchangedStandard(sel.group, o)) continue;
        const node: Node = { text, price, indent: false, rename: true, children: [] };
        titles.push(node);
        nodeByOption.set(o.id, node);
        continue;
      }
      // Inline sin padre = se pega al nombre del plato. Lo que dependa de esta opción
      // (el side del Deluxe) queda como línea normal, sin sangría.
      if (top && layout === 'inline') {
        const node: Node = { text, price, indent: false, children: [] };
        titles.push(node);
        nodeByOption.set(o.id, node);
        continue;
      }
      // "Salad instead of home fries" + Italian dressing: el aderezo va debajo, no pegado
      // ("Salad / Italian dressing instead of home fries" se leía como el aderezo en lugar
      // de las papas).
      if (parent?.swapFor && layout === 'inline') {
        const node: Node = { text, price, indent: true, ...(addon && price > 0 ? { addon: true } : {}), children: [] };
        parent.children.push(node);
        nodeByOption.set(o.id, node);
        continue;
      }
      if (parent && layout === 'inline') {
        // "Regular" en la cocción de una carne es lo normal y en cocina no se escribe:
        // "Side of Bacon", y solo lo distinto ("Side of Bacon / Crispy"). Pedro 2026-11-26.
        // Ojo: el Regular de las burgers es una pregunta del plato (no cuelga de otra
        // opción) y sí se imprime, porque significa sin lettuce & tomato y sin papas.
        if (!/^regular$/i.test(o.name.trim())) {
          parent.text += ` / ${text}`;
          parent.hidden = false; // "Bacon / Crispy": ya no es lo estándar sin cambiar
        }
        parent.price = round2(parent.price + price);
        if (addon && price > 0) parent.addon = true;
        // "Add 2 Eggs / Eggs: Scrambled"; "Add Bacon / Crispy" (también con Regular, que no
        // se escribe). La carne que es parte del plato (Two Eggs with Meat) no: es el plato.
        if (!parent.plate && (eggs || (cookPoint && parent.addon))) parent.key = true;
        nodeByOption.set(o.id, parent);
        continue;
      }
      const node: Node = { text, price, indent: layout === 'indent', addon, ...(layout === 'plate' ? { plate: true } : {}), ...(eggs && layout !== 'plate' ? { key: true } : {}), rank, children: [] };
      // Lo estándar sin cambiar queda en el árbol (lo que dependa de ella, "Cheese on
      // your fries", la sigue encontrando y entonces sí se escribe) pero no se imprime.
      if (layout !== 'plate' && isUnchangedStandard(sel.group, o)) node.hidden = true;
      else if (o.is_default !== true && swappedSide(sel.group)) {
        const side = swappedSide(sel.group) as string;
        if (side.toLowerCase() !== text.toLowerCase()) node.swapFor = side;
      }
      // Una sola elección, en una pregunta que no depende de otra, con 2+ alternativas.
      if (!node.hidden && top && sel.options.length === 1 && (sel.allOptions?.length ?? 0) >= 2) {
        node.choice = { option: o.name, of: sel.allOptions as string[] };
      }
      (parent ? parent.children : roots).push(node);
      nodeByOption.set(o.id, node);
    }
  };

  // "Cualquiera de estas" (Cheese on Potatoes cuelga de Home Fries, French Fries…):
  // va debajo de la que esté elegida.
  const parentOf = (s: LineSelection) => {
    for (const d of dependencyIds(s.group)) {
      const n = nodeByOption.get(d);
      if (n) return n;
    }
    return undefined;
  };
  for (const sel of sorted) {
    if (isConditional(sel)) continue;
    // "Cheese on your fries" con las papas estándar: cuelga de ellas y entonces sí se
    // escriben ("French Fries" / "with Swiss cheese"), igual que el condicional.
    const a = anchorOf.get(sel);
    const host = a && sel.group.ticket_layout === 'indent' ? nodeByOption.get(a.options[0].id) : undefined;
    if (host && !titles.includes(host) && !host.plate) place(sel, host);
    else place(sel, null, true);
  }

  // Condicionales: debajo de la opción que los abre. Puede haber cadenas (un condicional
  // que depende de otro), así que se repite hasta que no se pueda ubicar nada más; lo
  // que quede sin padre (datos raros) va como línea suelta, nunca se pierde.
  // Debajo de su opción van en el orden del menú (Potato & Vegetable → papa, después vegetal).
  const extraRank = (s: LineSelection) => (s.group.is_required === false ? 1 : 0);
  let pending = chosen.filter(isConditional)
    .sort((a, b) => extraRank(a) - extraRank(b) || (a.group.sort_order ?? 0) - (b.group.sort_order ?? 0));
  while (pending.length > 0) {
    // Ubicar y decidir qué queda pendiente en la MISMA pasada. Antes la lista de
    // pendientes se armaba antes de ubicar: en Deluxe → French Fries → Cheese on
    // Fries el queso encontraba padre en esta vuelta y se ubicaba otra vez en la
    // siguiente (línea repetida en ticket, Counter y email; ORD-261118-007).
    const next: LineSelection[] = [];
    for (const s of pending) {
      const parent = parentOf(s);
      if (parent) place(s, parent);
      else next.push(s);
    }
    if (next.length === pending.length) {
      for (const s of next) place(s, null);
      break;
    }
    pending = next;
  }

  mergeSwapWithCook(roots);

  const out: ModLine[] = [];
  const walk = (n: Node, depth: number) => {
    if (n.hidden && n.children.length === 0 && n.price === 0) return;
    const text = n.swapFor ? `${n.text} instead of ${n.swapFor}` : n.text;
    out.push({ text, price: n.price, indent: depth > 0 || n.indent, ...(n.addon ? { addon: true } : {}), ...(n.plate ? { plate: true } : {}), ...(n.choice && depth === 0 ? { choice: n.choice } : {}), ...(n.key ? { key: true } : {}) });
    for (const c of n.children) walk(c, depth + 1);
  };
  // Un título vacío es la cocción estándar con recargo: suma al plato sin escribir nada.
  for (const t of titles) out.push({ text: t.text, price: t.price, indent: false, title: true, ...(t.rename ? { rename: true } : {}) });
  // Lo que cuelga del nombre del plato (el side del Deluxe) se ordena junto con el resto:
  // antes salía primero y las papas quedaban arriba del punto de la carne.
  const body = [...titles.flatMap((t) => t.children), ...roots];
  body.sort((a, b) => compareRank(a.rank ?? [1], b.rank ?? [1]));
  for (const n of body) walk(n, 0);
  return out;
}

const SWAP_RE = /^(.+?)\s+instead of\s+(?:pork\s+)?(.+)$/i;
const COOK_RE = /^(.+?) \/ (.+)$/;

/**
 * "Turkey Bacon instead of pork bacon" + "Bacon / Crispy" → "Turkey Bacon / Crispy".
 * Por separado la cocina leía "Bacon / Crispy" y no sabía si el crispy era del bacon de
 * cerdo o del de pavo (Lumberjack, Pedro 2026-12-02). Solo se juntan si el punto es de la
 * MISMA carne que se cambió; las carnes aparte ('plate') nunca se tocan. Sin punto elegido,
 * el cambio queda como está.
 */
function mergeSwapWithCook(roots: Node[]): void {
  for (const swap of [...roots]) {
    if (swap.plate || !roots.includes(swap)) continue;
    const m = SWAP_RE.exec(swap.text);
    if (!m) continue;
    const meat = m[2].trim().toLowerCase();
    const i = roots.findIndex((c) => {
      if (c === swap || c.plate) return false;
      const cm = COOK_RE.exec(c.text);
      return !!cm && cm[1].trim().toLowerCase() === meat;
    });
    if (i < 0) continue;
    const cook = roots[i];
    swap.text = `${m[1].trim()} / ${(COOK_RE.exec(cook.text) as RegExpExecArray)[2]}`;
    swap.price = round2(swap.price + cook.price);
    if (cook.addon) swap.addon = true;
    if (cook.key) swap.key = true;
    swap.children.push(...cook.children);
    roots.splice(i, 1);
  }
}

/** Líneas de un ítem del carrito (los grupos vienen completos de /api/product-modifiers). */
export function cartModLines(selections: ModifierSelection[] | undefined): ModLine[] {
  return buildModLines(
    (selections ?? []).map((ms) => ({
      group: ms.group, options: ms.selectedOptions, allOptions: ms.group.options?.map((o) => o.name),
    })),
  );
}

/**
 * Líneas de un pedido ya guardado. Los pedidos nuevos traen la foto en modifier_lines;
 * los anteriores a este cambio caen al nombre de la opción con su precio.
 */
export function orderItemModLines(item: {
  modifier_lines?: unknown;
  order_item_modifiers?: { group_name?: string | null; option_name?: string | null; price_delta?: number | string | null }[];
}): ModLine[] {
  if (Array.isArray(item.modifier_lines)) {
    return (item.modifier_lines as Partial<ModLine>[])
      .filter((l) => typeof l?.text === 'string' && l.text)
      .map((l) => ({
        text: l.text as string, price: Number(l.price) || 0, indent: !!l.indent,
        ...(l.title ? { title: true } : {}),
        ...(l.plate ? { plate: true } : {}),
        ...(l.rename ? { rename: true } : {}),
        ...(l.key === true ? { key: true } : {}),
        ...(isChoice(l.choice) ? { choice: l.choice } : {}),
      }));
  }
  return (item.order_item_modifiers ?? [])
    .filter((m) => m.option_name)
    .map((m) => ({ text: m.option_name as string, price: Number(m.price_delta) || 0, indent: false }));
}

/**
 * "Cheeseburger" + líneas → título "Cheeseburger Deluxe" y el resto de las líneas.
 * El recargo de lo que va al título se suma al precio del plato (sale de las líneas).
 */
export function withTitle(name: string, lines: ModLine[]): { name: string; lines: ModLine[]; price: number } {
  // "Pastrami or Corned Beef Omelette" + Pastrami → "Pastrami Omelette" (Pedro 2026-11-20:
  // la elección quedaba como línea chica debajo y no se notaba qué carne era).
  const renamed = lines.find((l) => l.title && l.rename && l.text);
  let base = renamed?.text ?? name;
  let chosen: ModLine | undefined;
  if (!renamed) for (const l of lines) {
    if (!l.choice) continue;
    const renamed = nameWithChoice(name, l.choice.option, l.choice.of);
    if (renamed) { base = renamed; chosen = l; break; }
  }
  const parts = lines.filter((l) => l.title && l !== renamed);
  if (parts.length === 0 && !chosen && !renamed) return { name, lines, price: 0 };
  // Lo que va pegado a la elección ("Bacon / Crispy") pasa al nombre: antes se perdía y
  // el KDS decía solo "Bacon" aunque el cliente lo pidió crispy.
  if (chosen) base += attachedTo(chosen);
  return {
    name: [base, ...parts.map((p) => p.text).filter(Boolean)].join(' '),
    lines: lines.filter((l) => !l.title && l !== chosen),
    price: linesTotal([...parts, ...(chosen ? [chosen] : []), ...(renamed ? [renamed] : [])]),
  };
}

/** " / Crispy" de "Bacon / Crispy" (la elección es "Bacon"); "" si no hay nada pegado. */
function attachedTo(line: ModLine): string {
  if (!line.choice) return '';
  const option = renderTicketLabel(null, line.choice.option);
  if (line.text.startsWith(option)) return line.text.slice(option.length);
  const i = line.text.indexOf(' / ');
  return i >= 0 ? line.text.slice(i) : '';
}

function isChoice(c: unknown): c is { option: string; of: string[] } {
  if (!c || typeof c !== 'object') return false;
  const { option, of } = c as { option?: unknown; of?: unknown };
  return typeof option === 'string' && Array.isArray(of) && of.every((x) => typeof x === 'string');
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Lo que puede haber entre dos alternativas del nombre: ", ", " or ", ", or ", " o ", " / ". */
const SEPARATOR = /^(\s*,\s*|\s*,?\s+(or|o)\s+|\s*\/\s*)$/i;

/**
 * Si el nombre del plato lista las alternativas de la pregunta, lo reescribe con la elegida:
 *   "Pastrami or Corned Beef Omelette", Pastrami               → "Pastrami Omelette"
 *   "Tomato or V8 Juice", Tomato Juice                         → "Tomato Juice"
 *   "Bacon, Sausage, Ham or Turkey Sausage", Ham               → "Ham"
 *   "Cereal with Seasonal Berries or Fruit Salad", Fruit Salad → "Cereal with Fruit Salad"
 * Cada alternativa tiene que estar en el nombre (entera, o sus primeras palabras: "Tomato"
 * de "Tomato Juice") y entre una y otra solo puede haber comas, "or"/"o" o "/". Si algo no
 * cuadra devuelve null y el plato se muestra como siempre: nombre + línea.
 */
export function nameWithChoice(name: string, chosen: string, alternatives: string[]): string | null {
  if (alternatives.length < 2 || !alternatives.includes(chosen)) return null;
  const spans: { start: number; end: number }[] = [];
  for (const alt of alternatives) {
    const words = alt.split(' — ')[0].trim().split(/\s+/);
    let span: { start: number; end: number } | null = null;
    for (let k = words.length; k >= 1 && !span; k--) {
      // Sin lookbehind: Safari de iOS < 16.4 no lo soporta y esto corre también en el carrito.
      const m = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRe(words.slice(0, k).join(' '))})(?=$|[^\\p{L}\\p{N}])`, 'iu').exec(name);
      if (m) span = { start: m.index + m[1].length, end: m.index + m[1].length + m[2].length };
    }
    if (!span) return null;
    spans.push(span);
  }
  spans.sort((a, b) => a.start - b.start);
  for (let i = 1; i < spans.length; i++) {
    if (spans[i].start < spans[i - 1].end) return null;
    if (!SEPARATOR.test(name.slice(spans[i - 1].end, spans[i].start))) return null;
  }
  const option = chosen.split(' — ')[0].trim();
  const out = `${name.slice(0, spans[0].start)}${option}${name.slice(spans[spans.length - 1].end)}`
    // "Tomato or V8 Juice" + "V8 Juice" no deja "V8 Juice Juice".
    .replace(new RegExp('(^|[^\\p{L}\\p{N}])([\\p{L}\\p{N}]+)\\s+\\2(?=$|[^\\p{L}\\p{N}])', 'giu'), '$1$2')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out || null;
}

/**
 * Para la página de seguimiento del cliente: "Cheeseburger Deluxe" y sus líneas con
 * precio, igual que el carrito. Va en la respuesta pública (no hay datos privados).
 */
export function customerItemLines(item: Parameters<typeof orderItemModLines>[0] & { product?: { name?: string | null } | null }) {
  const { name, lines } = withTitle(item.product?.name ?? '', orderItemModLines(item));
  return { display_name: name || null, lines: lines.map(({ text, price, indent }) => ({ text, price, indent })) };
}

export interface PlateItem {
  /** "Side of Bacon : Crispy" — igual que si se hubiera pedido suelto. */
  name: string;
  /** Precio por unidad del plato que la eligió. */
  unitPrice: number;
  /** Lo que cuelga de ella (raro: un condicional con línea propia). */
  lines: ModLine[];
}

/**
 * Para el personal (ticket, Counter, cocina): lo que va "en su propio plato" sale como
 * artículo aparte, con su precio, y deja de estar dentro del plato que la eligió.
 *
 *   1 Avocado Toast        $22.90         1 Avocado Toast        $15.95
 *       Eggs: Poached               →          Eggs: Poached
 *       Side Bacon  +$6.95                 1 Side of Bacon         $6.95
 *
 * El total del pedido no cambia: el precio de la carne se resta del plato. Las líneas con
 * sangría que siguen a la carne son suyas (un condicional que depende de ella).
 */
export function splitPlates(lines: ModLine[]): { lines: ModLine[]; plates: PlateItem[] } {
  const keep: ModLine[] = [];
  const plates: PlateItem[] = [];
  let current: PlateItem | null = null;
  for (const l of lines) {
    if (l.plate) {
      current = { name: l.text, unitPrice: l.price, lines: [] };
      plates.push(current);
      continue;
    }
    if (current && l.indent && !l.title) {
      current.lines.push({ ...l, indent: false });
      current.unitPrice = round2(current.unitPrice + l.price);
      continue;
    }
    current = null;
    keep.push(l);
  }
  return { lines: keep, plates };
}

/** Lo que suman las carnes aparte por unidad (se resta del precio del plato). */
export function platesTotal(plates: PlateItem[]): number {
  return round2(plates.reduce((s, p) => s + p.unitPrice, 0));
}

/** Suma de los recargos (para mostrar el precio base del plato = unitario − esto). */
export function linesTotal(lines: ModLine[]): number {
  return round2(lines.reduce((s, l) => s + l.price, 0));
}

/**
 * Formato para el ticket térmico: "texto\tprecio". La app Android ≥1.0.3 parte en el
 * tab y alinea el precio a la derecha según el ancho de SU papel (la web no lo conoce).
 */
export function ticketModifierStrings(lines: ModLine[], money: (n: number) => string): string[] {
  return lines.map((l) => `${l.indent ? '  ' : ''}${l.text}${l.price > 0 ? `\t${money(l.price)}` : ''}`);
}
