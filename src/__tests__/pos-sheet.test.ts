import { describe, it, expect } from 'vitest';
import {
  planPosSheet,
  isFoldable,
  shortGroupLabel,
  isRemovalGroup,
  isAsItComesGroup,
  asItComesLabel,
  foldedAnswer,
  posFoldKids,
} from '@/lib/pos-sheet';
import type { ModifierGroup } from '@/types';

let n = 0;
/** Opciones: [nombre, precio, por defecto?]. Por defecto: opcional, una sola respuesta. */
function group(
  name: string,
  opts: Array<[string, number, boolean?]>,
  over: Partial<ModifierGroup> = {},
): ModifierGroup {
  const id = `g${++n}`;
  return {
    id,
    product_id: 'p',
    name,
    selection_type: 'single',
    min_select: 0,
    max_select: 1,
    is_required: false,
    sort_order: n,
    display_type: 'grid',
    options: opts.map(([o, price, def], i) => ({
      id: `${id}-o${i}`,
      group_id: id,
      name: o,
      price_delta: price,
      is_default: !!def,
      sort_order: i,
    })),
    ...over,
  } as ModifierGroup;
}
const opt = (g: ModifierGroup, name: string) => g.options.find((o) => o.name === name)!.id;
const on = (g: ModifierGroup, name: string): Partial<ModifierGroup> => ({ depends_on_option_ids: [opt(g, name)] });

/** "Two Eggs with Meat" como está cargado en Buccaneer (2026-12-05), resumido. */
function twoEggsWithMeat() {
  const meat = group('Which meat?', [['Ham', 0], ['Bacon', 0], ['Turkey Bacon', 1]], { is_required: true, min_select: 1 });
  const crispy = group('Bacon: how crispy?', [['Regular', 0, true], ['Crispy', 0]], { is_required: true, min_select: 1, ...on(meat, 'Bacon') });
  const eggs = group('How do you want your eggs?', [['Over Easy', 0], ['Scrambled', 0]], { is_required: true, min_select: 1 });
  const extraEggs = group('Extra eggs', [['Add 1 Egg', 1.25], ['Add 2 Eggs', 2.5]]);
  const whites = group('Make it egg whites', [['Egg Whites', 1.25]]);
  const toast = group('Comes with white toast. Want to swap?', [['White Toast', 0, true], ['Rye Toast', 0], ['Bagel', 1.25]]);
  const creamCheese = group('Cream cheese on your bagel', [['Cream Cheese', 1]], on(toast, 'Bagel'));
  const potatoes = group('Comes with home fries. Want to swap?', [['Home Fries', 0, true], ['Salad', 0], ['Onion Rings', 1.5]]);
  const dressing = group('Which dressing? It comes on the side', [['Ranch', 0], ['Italian', 0]], { is_required: true, min_select: 1, ...on(potatoes, 'Salad') });
  const cheesePotatoes = group('Cheese on your potatoes', [['American', 1.25], ['Cheddar', 1.25]], on(potatoes, 'Home Fries'));
  const sideMeat = group('Add an extra side of meat', [['Bacon', 6.95], ['Sausage', 6.95]], { selection_type: 'multi', max_select: 6 });
  const sideBacon = group('Side of bacon: how crispy?', [['Regular', 0, true], ['Crispy', 0]], { is_required: true, min_select: 1, ...on(sideMeat, 'Bacon') });
  const pancake = group('Add a pancake or French toast', [['Pancake', 3.95], ['French Toast', 3.95]], { selection_type: 'multi', max_select: 2 });
  const all = [meat, crispy, eggs, extraEggs, whites, toast, creamCheese, potatoes, dressing, cheesePotatoes, sideMeat, sideBacon, pancake];
  return { all, meat, crispy, eggs, extraEggs, whites, toast, creamCheese, potatoes, dressing, cheesePotatoes, sideMeat, sideBacon, pancake };
}

describe('planPosSheet', () => {
  it('lo básico arriba: lo obligatorio, lo que el plato trae y lo que cuelga de eso sin costo', () => {
    const d = twoEggsWithMeat();
    const plan = planPosSheet(d.all, d.all);
    expect(plan.basics.map((g) => g.name)).toEqual([
      'Which meat?',
      'Bacon: how crispy?',
      'How do you want your eggs?',
      'Comes with white toast. Want to swap?',
      'Comes with home fries. Want to swap?',
      'Which dressing? It comes on the side',
    ]);
  });

  it('lo opcional con precio va a Add-ons, también lo que cuelga de algo básico (queso en las papas)', () => {
    const d = twoEggsWithMeat();
    const plan = planPosSheet(d.all, d.all);
    expect(plan.addons.map((a) => a.group.name)).toEqual([
      'Extra eggs',
      'Make it egg whites',
      'Cream cheese on your bagel',
      'Cheese on your potatoes',
      'Add a pancake or French toast',
    ]);
  });

  it('omelette: "Add cheese" antes que el queso de las papas, el pancake al final (Pedro, 2026-12-07)', () => {
    // Orden de los datos de Buccaneer: papas (10), queso en las papas (11), Add cheese (40)…
    const potatoes = group('Comes with home fries. Want to swap?', [['Home Fries', 0, true], ['Grits', 0]]);
    const cheesePotatoes = group('Cheese on your potatoes', [['American', 1.25], ['Cheddar', 1.25]], on(potatoes, 'Home Fries'));
    const cheeseGrits = group('Cheese on your grits', [['American', 1.25]], on(potatoes, 'Grits'));
    const addCheese = group('Add cheese', [['American', 1.25], ['Cheddar', 1.25]], { selection_type: 'multi', max_select: 6 });
    const addVeg = group('Add vegetables', [['Onions', 1], ['Peppers', 1]], { selection_type: 'multi', max_select: 6 });
    const extraEggs = group('Extra eggs', [['Add 1 Egg', 1.25]]);
    const sideMeat = group('Side of meat on its own plate?', [['Bacon', 6.95]], { selection_type: 'multi', max_select: 6 });
    const pancake = group('Add a pancake or French toast', [['Pancake', 3.95]], { selection_type: 'multi', max_select: 2 });
    const all = [potatoes, cheesePotatoes, cheeseGrits, addCheese, addVeg, extraEggs, sideMeat, pancake];
    const plan = planPosSheet(all, all);
    expect(plan.addons.map((a) => a.group.name)).toEqual([
      'Add cheese',
      'Add vegetables',
      'Extra eggs',
      'Cheese on your potatoes',
      'Cheese on your grits',
      'Add a pancake or French toast',
    ]);
  });

  it('sin "side of meat" en el plato, el pancake igual va al final', () => {
    const potatoes = group('Comes with home fries. Want to swap?', [['Home Fries', 0, true]]);
    const cheesePotatoes = group('Cheese on your potatoes', [['American', 1.25]], on(potatoes, 'Home Fries'));
    const addMeat = group('Add meat', [['Bacon', 3]]);
    const pancake = group('Add a pancake or French toast', [['Pancake', 3.95]]);
    const all = [potatoes, cheesePotatoes, addMeat, pancake];
    const plan = planPosSheet(all, all);
    expect(plan.addons.map((a) => a.group.name)).toEqual(['Add meat', 'Cheese on your potatoes', 'Add a pancake or French toast']);
  });

  it('"Side of meat" y su pregunta de cocción quedan aparte (son el botón Sides)', () => {
    const d = twoEggsWithMeat();
    const plan = planPosSheet(d.all, d.all);
    expect([...plan.sideIds]).toEqual([d.sideMeat.id, d.sideBacon.id]);
    expect(plan.basics).not.toContain(d.sideBacon);
  });

  it('una pregunta que cuelga de un agregado va dentro de su fila, aunque tenga precio', () => {
    const addEggs = group('Add eggs', [['2 Eggs', 3]]);
    const how = group('How do you want your eggs?', [['Over Easy', 0], ['Scrambled', 0]], { is_required: true, min_select: 1, ...on(addEggs, '2 Eggs') });
    const cheese = group('Cheese on your eggs', [['American', 1.25]], on(addEggs, '2 Eggs'));
    const all = [addEggs, how, cheese];
    const plan = planPosSheet(all, all);
    expect(plan.addons).toHaveLength(1);
    expect(plan.addons[0].children.map((g) => g.name)).toEqual(['How do you want your eggs?', 'Cheese on your eggs']);
    expect(plan.addonRootOf.get(how.id)).toBe(addEggs.id);
    expect(plan.basics).toHaveLength(0);
  });

  it('lo opcional gratis (Syrup) se queda arriba: no tiene precio y la cocina lo necesita', () => {
    const syrup = group('Syrup', [['Syrup', 0]]);
    const plan = planPosSheet([syrup], [syrup]);
    expect(plan.basics).toEqual([syrup]);
    expect(plan.addons).toHaveLength(0);
  });

  it('sabe de qué agregado cuelga una pregunta aunque hoy no se vea (no es un checkbox suelto)', () => {
    const addEggs = group('Add eggs', [['2 Eggs', 3]]);
    const how = group('How do you want your eggs?', [['Over Easy', 0]], { is_required: true, min_select: 1, ...on(addEggs, '2 Eggs') });
    const whites = group('Make it egg whites', [['Egg Whites', 1.25]]);
    // Sin "2 Eggs" elegido, la pregunta de los huevos no está visible.
    const plan = planPosSheet([addEggs, whites], [addEggs, how, whites]);
    expect(plan.withDependents.has(addEggs.id)).toBe(true);
    expect(plan.withDependents.has(whites.id)).toBe(false);
  });

  it('una pregunta que cuelga de un "side of meat" y también de la carne del plato se ve en la ficha', () => {
    const d = twoEggsWithMeat();
    const both = group('Bacon: how crispy?', [['Regular', 0, true], ['Crispy', 0]], {
      is_required: true,
      min_select: 1,
      depends_on_option_ids: [opt(d.sideMeat, 'Bacon'), opt(d.meat, 'Bacon')],
    });
    const all = [d.meat, d.sideMeat, both];
    const plan = planPosSheet(all, all);
    expect(plan.basics).toContain(both);
    expect(plan.sideIds.has(both.id)).toBe(false);
  });

  it('solo dibuja lo visible: sin la raíz a la vista, una hija activa no se pierde', () => {
    const d = twoEggsWithMeat();
    const visible = d.all.filter((g) => g !== d.sideMeat && g !== d.sideBacon);
    const addEggs = group('Add eggs', [['2 Eggs', 3]]);
    const how = group('How do you want your eggs?', [['Over Easy', 0]], { is_required: true, min_select: 1, ...on(addEggs, '2 Eggs') });
    const plan = planPosSheet([...visible, how], [...d.all, addEggs, how]);
    expect(plan.addons.some((a) => a.group.id === how.id)).toBe(true);
  });
});

describe('isFoldable / shortGroupLabel', () => {
  it('se pliega lo de una sola respuesta', () => {
    expect(isFoldable(group('Which meat?', [['Ham', 0], ['Bacon', 0]]))).toBe(true);
    expect(isFoldable(group('Which vegetables?', [['Peppers', 0], ['Onions', 0]], { selection_type: 'multi', max_select: 2 }))).toBe(false);
  });

  it('nombre corto de la línea plegada', () => {
    expect(shortGroupLabel('Comes with home fries. Want to swap?', 'en')).toBe('Potatoes');
    expect(shortGroupLabel('Comes with white toast. Want to swap?', 'es')).toBe('Tostada');
    expect(shortGroupLabel('How do you want your eggs?', 'en')).toBe('Eggs');
    expect(shortGroupLabel('Which meat?', 'en')).toBe('Meat');
    expect(shortGroupLabel('Bacon: how crispy?', 'en')).toBeNull();
  });

  it('burgers y cenas: la línea plegada no repite la pregunta entera ni dos "Potatoes"', () => {
    expect(shortGroupLabel('Potato & vegetable, linguine or rice?', 'en')).toBe('Side');
    expect(shortGroupLabel('Which potato?', 'en')).toBe('Potatoes');
    expect(shortGroupLabel('Comes with Cheddar cheese. Want to swap?', 'en')).toBe('Cheese');
    expect(shortGroupLabel('Comes with bacon. Want to swap?', 'es')).toBe('Carne');
    expect(shortGroupLabel('Comes with fried onions. Want to change?', 'en')).toBe('Onions');
    expect(shortGroupLabel('How do you want it cooked?', 'en')).toBe('Cooked');
    expect(shortGroupLabel('How do you want your steak?', 'es')).toBe('Punto');
    expect(shortGroupLabel('How do you want your eggs?', 'en')).toBe('Eggs');
    expect(shortGroupLabel('Fried or broiled shrimp?', 'en')).toBe('Shrimp');
    expect(shortGroupLabel('Regular or Deluxe?', 'en')).toBe('Regular or Deluxe');
    expect(shortGroupLabel('Comes with waffle fries. Want to swap?', 'en')).toBe('Potatoes');
    expect(shortGroupLabel('Which sauce for your linguine?', 'es')).toBe('Salsa');
    // La regex no salta de una oración a otra.
    expect(shortGroupLabel('Comes with fries. Cheese on top?', 'en')).toBe('Potatoes');
  });

  it('todo el menú: la jalea, la mantequilla y la guarnición de pasta no se llaman "Bread" ni "Potatoes"', () => {
    expect(shortGroupLabel('Jelly: on the bagel or on the side?', 'en')).toBe('Jelly');
    expect(shortGroupLabel('Comes with butter on the bagel. Want to change?', 'es')).toBe('Mantequilla');
    expect(shortGroupLabel('Comes with a bagel. Want to swap?', 'en')).toBe('Bread');
    expect(shortGroupLabel('Linguine, penne, fettuccine, rice or potato & vegetable?', 'en')).toBe('Side');
    expect(shortGroupLabel('Penne, linguine, fettuccine or rice?', 'en')).toBe('Side');
  });
});

describe('Add-ons: lo que mayormente cobra', () => {
  it('"Choose your cheese (1 included)" (5 gratis + Feta +$1.35) es parte del plato, no un agregado', () => {
    const cheese = group('Choose your cheese (1 included)', [['American', 0], ['Cheddar', 0], ['Swiss', 0], ['Mozzarella', 0], ['Pepper Jack', 0], ['Feta', 1.35]]);
    const plan = planPosSheet([cheese], [cheese]);
    expect(plan.basics).toEqual([cheese]);
    expect(plan.addons).toHaveLength(0);
  });

  it('"Add a topping" (5 pagas + Whipped Cream gratis) sigue en Add-ons', () => {
    const topping = group('Add a topping', [['Whipped Cream', 0], ['Strawberries', 2], ['Bananas', 2], ['Blueberries', 2], ['Nutella', 2], ['Pecans', 2]], { selection_type: 'multi', max_select: 6 });
    const plan = planPosSheet([topping], [topping]);
    expect(plan.addons.map((a) => a.group)).toEqual([topping]);
  });
});

describe('Ingredients y "Comes with" sin opción por defecto', () => {
  it('"Remove anything?" y "Hold the lettuce or tomato?" son de sacar; lo que cobra o es obligatorio, no', () => {
    expect(isRemovalGroup(group('Remove anything?', [['No BBQ Sauce', 0], ['No Pickle', 0]], { selection_type: 'multi', max_select: 3 }))).toBe(true);
    expect(isRemovalGroup(group('Hold the lettuce or tomato?', [['No Lettuce', 0], ['No Tomato', 0]], { selection_type: 'multi', max_select: 2 }))).toBe(true);
    expect(isRemovalGroup(group('Onions', [['No Onion', 0], ['Raw Onion', 0]]))).toBe(false);
    expect(isRemovalGroup(group('Remove anything?', [['No Pickle', 0.5]]))).toBe(false);
    expect(isRemovalGroup(group('Remove anything?', [['No Pickle', 0]], { is_required: true, min_select: 1 }))).toBe(false);
    // "Nothing" o "Northern" no empiezan con "No".
    expect(isRemovalGroup(group('Sauce', [['Northern Gravy', 0]]))).toBe(false);
  });

  it('"Comes with fried onions" sin default se pliega con lo que trae', () => {
    const onions = group('Comes with fried onions. Want to change?', [['Raw Onion', 0], ['No Onion', 0]]);
    expect(isAsItComesGroup(onions)).toBe(true);
    expect(isAsItComesGroup(group('Comes with home fries. Want to swap?', [['Home Fries', 0, true], ['Salad', 0]]))).toBe(false);
    expect(asItComesLabel('Comes with fried onions. Want to change?')).toBe('Fried onions');
    expect(asItComesLabel('Viene con cebolla frita. ¿Quieres cambiarla?')).toBe('Cebolla frita');
    expect(asItComesLabel('Which onions?')).toBeNull();
  });
});

describe('planPosSheet: lo gratis después de Add-ons (2026-12-08)', () => {
  it('waffle: syrup y azúcar bajan debajo de Add-ons; lo de arriba se queda', () => {
    const remove = group('Remove anything?', [['No Butter', 0]]);
    const eggs = group('Add eggs', [['2 Eggs', 2.5], ['3 Eggs', 3.75]]);
    const how = group('How do you want your eggs?', [['Scrambled', 0], ['Over Easy', 0]], { is_required: true, min_select: 1, ...on(eggs, '2 Eggs') });
    const meat = group('Add meat', [['Bacon', 3], ['Sausage', 3]]);
    const syrup = group('Syrup', [['Sugar-free syrup', 0]]);
    const sugar = group('Powdered sugar', [['Powdered sugar', 0]]);
    const onions = group('Comes with fried onions. Want to change?', [['Raw Onion', 0], ['No Onion', 0]]);
    const all = [remove, eggs, how, meat, syrup, sugar, onions];
    const plan = planPosSheet(all, all);
    // Ingredients va al final de lo básico, antes de Add-ons (2026-12-12).
    expect(plan.basics.map((g) => g.name)).toEqual(['Comes with fried onions. Want to change?', 'Remove anything?']);
    expect(plan.addons.map((a) => a.group.name)).toEqual(['Add eggs', 'Add meat']);
    expect(plan.tail.map((g) => g.name)).toEqual(['Syrup', 'Powdered sugar']);
  });

  it('lo gratis que va antes del primer agregado se queda arriba', () => {
    const syrup = group('Syrup', [['Sugar-free syrup', 0]]);
    const eggs = group('Add eggs', [['2 Eggs', 2.5]]);
    const all = [syrup, eggs];
    const plan = planPosSheet(all, all);
    expect(plan.basics.map((g) => g.name)).toEqual(['Syrup']);
    expect(plan.tail).toEqual([]);
  });
});

// Pedro 2026-12-09: "Side · Potato & Vegetable", "Potatoes · Mashed Potatoes" y
// "Which vegetable? · Corn" eran tres tarjetas para decir una papa y un vegetal.
describe('ficha POS — lo que cuelga de una pregunta va en su tarjeta', () => {
  it('Potato & Vegetable se reemplaza por la papa y el vegetal', () => {
    expect(foldedAnswer('Potato & Vegetable', 'Potato & Vegetable', [
      { groupName: 'Which potato?', answer: 'Mashed Potatoes' },
      { groupName: 'Which vegetable?', answer: 'Corn' },
    ], 'en')).toBe('Mashed Potatoes & Corn');
  });
  it('Soup → la sopa elegida', () => {
    expect(foldedAnswer('Soup', 'Soup', [{ groupName: 'Which soup?', answer: 'Chicken Soup' }], 'en')).toBe('Chicken Soup');
  });
  it('Tossed Salad + aderezo', () => {
    expect(foldedAnswer('Tossed Salad', 'Tossed Salad', [{ groupName: 'Which dressing? It comes on the side', answer: 'Italian' }], 'en'))
      .toBe('Tossed Salad, Italian dressing');
    expect(foldedAnswer('Tossed Salad', 'Ensalada', [{ groupName: 'Which dressing? It comes on the side', answer: 'Italiano' }], 'es'))
      .toBe('Ensalada, aderezo Italiano');
  });
  it('Linguine + salsa: el linguine no se pierde', () => {
    expect(foldedAnswer('Linguine', 'Linguine', [{ groupName: 'Which sauce for your linguine?', answer: 'Marinara' }], 'en'))
      .toBe('Linguine, Marinara sauce');
  });
  it('Bacon + punto', () => {
    expect(foldedAnswer('Bacon', 'Bacon', [{ groupName: 'Bacon: how crispy?', answer: 'Crispy' }], 'en')).toBe('Bacon, Crispy');
  });

  const grp = (id: string, name: string, opts: string[], dep?: string) => ({
    id, name, selection_type: 'single', max_select: 1, min_select: 1, is_required: true,
    depends_on_option_id: dep ?? null,
    options: opts.map((n) => ({ id: `${id}:${n}`, name: n, price_delta: 0 })),
  }) as unknown as ModifierGroup;

  it('qué preguntas van dentro de cuál; las papas del Deluxe tienen su propia tarjeta', () => {
    const side = grp('side', 'Potato & vegetable, linguine or rice?', ['Potato & Vegetable', 'Rice']);
    const potato = grp('pot', 'Which potato?', ['Mashed Potatoes'], 'side:Potato & Vegetable');
    const veg = grp('veg', 'Which vegetable?', ['Corn'], 'side:Potato & Vegetable');
    const style = grp('style', 'Regular or Deluxe?', ['Regular', 'Deluxe']);
    const fries = grp('fries', 'Comes with French fries. Want to swap?', ['French Fries', 'Salad'], 'style:Deluxe');
    const dressing = grp('dr', 'Which dressing? It comes on the side', ['Italian'], 'fries:Salad');
    const kids = posFoldKids([side, potato, veg, style, fries, dressing]);
    expect(kids.get('side')?.map((g) => g.id)).toEqual(['pot', 'veg']);
    expect(kids.has('style')).toBe(false);
    expect(kids.get('fries')?.map((g) => g.id)).toEqual(['dr']);
  });
});
