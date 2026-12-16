import { describe, it, expect } from 'vitest';
import {
  buildModLines, renderTicketLabel, orderItemModLines, linesTotal, ticketModifierStrings, withTitle, customerItemLines, nameWithChoice,
  type LineSelection,
} from '@/lib/modifier-lines';

const g = (id: string, sort: number, extra: Partial<LineSelection['group']> = {}) =>
  ({ id, name: id, sort_order: sort, ...extra });
const o = (id: string, price = 0) => ({ id, name: id, price_delta: price });

describe('buildModLines — cambio a turkey + punto de la carne (Lumberjack)', () => {
  const swap = g('Prefer turkey instead of pork?', 11);
  const bacon = g('Bacon: how crispy?', 12, { ticket_label: 'Bacon / {option}' });
  const sausage = g('Sausage: how cooked?', 13, { ticket_label: 'Sausage / {option}' });
  const side = g('Add an extra side of meat', 50, { ticket_label: 'Side of {option}', ticket_layout: 'plate' });

  it('"Turkey Bacon instead of pork bacon" + "Bacon / Crispy" → "Turkey Bacon / Crispy"', () => {
    expect(buildModLines([
      { group: swap, options: [o('Turkey Bacon instead of pork bacon'), o('Turkey Sausage instead of pork sausage')] },
      { group: bacon, options: [o('Crispy')] },
      { group: sausage, options: [o('Split')] },
    ]).map((l) => l.text)).toEqual(['Turkey Bacon / Crispy', 'Turkey Sausage / Split']);
  });

  it('solo cambia una carne: la otra queda con su punto, sin juntar', () => {
    expect(buildModLines([
      { group: swap, options: [o('Turkey Sausage instead of pork sausage')] },
      { group: bacon, options: [o('Crispy')] },
    ]).map((l) => l.text)).toEqual(['Turkey Sausage instead of pork sausage', 'Bacon / Crispy']);
  });

  it('sin punto elegido el cambio queda tal cual; un side de bacon aparte nunca se junta', () => {
    const lines = buildModLines([
      { group: swap, options: [o('Turkey Bacon instead of pork bacon')] },
      { group: side, options: [o('Bacon', 6.95)] },
    ]);
    expect(lines.map((l) => l.text)).toEqual(['Turkey Bacon instead of pork bacon', 'Side of Bacon']);
    expect(lines[1].plate).toBe(true);
  });
});

describe('renderTicketLabel', () => {
  it('reemplaza {option} y sin plantilla deja el nombre', () => {
    expect(renderTicketLabel('with {option} cheese', 'Swiss')).toBe('with Swiss cheese');
    expect(renderTicketLabel(null, 'Over Hard')).toBe('Over Hard');
    expect(renderTicketLabel('  ', 'Rye')).toBe('Rye');
    expect(renderTicketLabel('Side', 'Bacon')).toBe('Side Bacon');
  });
});

describe('buildModLines — el pedido de Pedro (Two Eggs, Any Style)', () => {
  const lines = buildModLines([
    // desordenado a propósito: manda sort_order, no el orden en que llegan
    { group: g('Side Bacon Style', 81, { depends_on_option_id: 'Bacon', ticket_layout: 'inline' }), options: [o('Crispy')] },
    { group: g('Side of Meat', 80, { ticket_label: 'Side {option}' }), options: [o('Bacon', 7.95), o('Sausage', 7.95)] },
    { group: g('Side Sausage Style', 82, { depends_on_option_id: 'Sausage', ticket_layout: 'inline' }), options: [o('Split')] },
    { group: g('Egg Style', 0, { ticket_label: 'Eggs: {option}' }), options: [o('Over Hard')] },
    { group: g('Cheese on Eggs', 1, { ticket_label: 'with {option} cheese', ticket_layout: 'indent' }), options: [o('Swiss', 1.5)] },
    { group: g('Potatoes or Side', 3), options: [o('Sweet Potato Fries', 1.5)] },
    { group: g('Cheese on Potatoes', 4, { ticket_label: 'with {option} cheese', ticket_layout: 'indent' }), options: [o('Mozzarella', 1.5)] },
  ]);

  it('una línea por cosa, en orden, con sangría y el punto pegado a la carne', () => {
    expect(lines).toEqual([
      { text: 'Eggs: Over Hard', price: 0, indent: false, key: true },
      { text: 'with Swiss cheese', price: 1.5, indent: true },
      { text: 'Sweet Potato Fries', price: 1.5, indent: false },
      { text: 'with Mozzarella cheese', price: 1.5, indent: true },
      { text: 'Side Bacon / Crispy', price: 7.95, indent: false },
      { text: 'Side Sausage / Split', price: 7.95, indent: false },
    ]);
  });

  it('la suma de las líneas es lo que se cobra por las opciones', () => {
    expect(linesTotal(lines)).toBe(20.4);
  });
});

describe('buildModLines — condicionales', () => {
  it('un grupo condicional va con sangría debajo de la opción que lo abre (cena: Potato & Vegetable)', () => {
    const lines = buildModLines([
      { group: g('Potato & vegetable, linguine or rice?', 4), options: [o('Potato & Vegetable')] },
      { group: g('Potato', 5, { depends_on_option_id: 'Potato & Vegetable' }), options: [o('Mashed Potatoes')] },
      { group: g('Vegetable', 6, { depends_on_option_id: 'Potato & Vegetable' }), options: [o('Broccoli')] },
      { group: g('Soup or Salad', 3), options: [o('Caesar Salad')] },
    ]);
    expect(lines.map((l) => `${l.indent ? '  ' : ''}${l.text}`)).toEqual([
      'Caesar Salad', 'Potato & Vegetable', '  Mashed Potatoes', '  Broccoli',
    ]);
  });

  it('cadena de dos niveles (Deluxe → side → queso) no repite el queso (ORD-261118-007)', () => {
    const lines = buildModLines([
      { group: g('Style', 0, { ticket_layout: 'inline' }), options: [o('Deluxe', 4)] },
      { group: g('Side', 1, { depends_on_option_id: 'Deluxe' }), options: [o('French Fries')] },
      { group: g('Cheese on Fries', 2, { depends_on_option_id: 'French Fries', ticket_layout: 'indent' }), options: [o('Cheese on Fries', 1.5)] },
      { group: g('Cooking', 3), options: [o('Medium Rare')] },
    ]);
    expect(lines.filter((l) => l.text === 'Cheese on Fries')).toHaveLength(1);
    expect(linesTotal(lines)).toBe(5.5);
  });

  it('un condicional sin padre no se pierde', () => {
    const lines = buildModLines([
      { group: g('Bacon Style', 1, { depends_on_option_id: 'missing', ticket_layout: 'inline' }), options: [o('Crispy')] },
    ]);
    expect(lines).toEqual([{ text: 'Crispy', price: 0, indent: false }]);
  });
});

describe('Style al título (Pedro: "Cheeseburger Deluxe", "Cheeseburger Regular")', () => {
  const style = g('Style', 0, { ticket_layout: 'inline' });
  const deluxe = { id: 'Deluxe', name: 'Deluxe — lettuce, tomato & choice of side', price_delta: 4 };

  it('Deluxe se pega al nombre, suma su precio al plato y su side queda como línea', () => {
    const lines = buildModLines([
      { group: g('Cooking Temperature', 2), options: [o('Medium')] },
      { group: style, options: [deluxe] },
      { group: g('Choice of Side', 1, { depends_on_option_id: 'Deluxe' }), options: [o('French Fries')] },
    ]);
    const t = withTitle('Cheeseburger', lines);
    expect(t.name).toBe('Cheeseburger Deluxe');
    expect(t.price).toBe(4);
    expect(t.lines).toEqual([
      { text: 'French Fries', price: 0, indent: false },
      { text: 'Medium', price: 0, indent: false },
    ]);
  });

  it('Regular también va al título', () => {
    const t = withTitle('Cheeseburger', buildModLines([{ group: style, options: [o('Regular')] }]));
    expect(t).toEqual({ name: 'Cheeseburger Regular', lines: [], price: 0 });
  });

  it('la foto del pedido conserva la marca de título', () => {
    expect(withTitle('Cheeseburger', orderItemModLines({ modifier_lines: [{ text: 'Deluxe', price: 4, indent: false, title: true }] })).name)
      .toBe('Cheeseburger Deluxe');
  });
});

describe('orderItemModLines', () => {
  it('usa la foto del pedido si existe', () => {
    expect(orderItemModLines({ modifier_lines: [{ text: 'Side Bacon / Crispy', price: 7.95, indent: false }] }))
      .toEqual([{ text: 'Side Bacon / Crispy', price: 7.95, indent: false }]);
  });
  it('pedidos viejos: el nombre de la opción con su precio', () => {
    expect(orderItemModLines({ modifier_lines: null, order_item_modifiers: [{ group_name: 'Toast', option_name: 'Rye', price_delta: 0 }] }))
      .toEqual([{ text: 'Rye', price: 0, indent: false }]);
  });
});

describe('ticketModifierStrings', () => {
  it('texto\\tprecio, con sangría y sin precio cuando es $0', () => {
    expect(ticketModifierStrings(
      [{ text: 'Eggs: Over Hard', price: 0, indent: false }, { text: 'with Swiss cheese', price: 1.5, indent: true }],
      (n) => `$${n.toFixed(2)}`,
    )).toEqual(['Eggs: Over Hard', '  with Swiss cheese\t$1.50']);
  });
});

describe('customerItemLines (seguimiento del cliente)', () => {
  it('nombre con el estilo y líneas sin la marca de título', () => {
    expect(customerItemLines({
      product: { name: 'Cheeseburger' },
      modifier_lines: [{ text: 'Deluxe', price: 4, indent: false, title: true }, { text: 'Waffle Fries', price: 1.5, indent: false }],
    })).toEqual({ display_name: 'Cheeseburger Deluxe', lines: [{ text: 'Waffle Fries', price: 1.5, indent: false }] });
  });
});

describe('buildModLines — dependencia "cualquiera de estas"', () => {
  it('Cheese on Potatoes va debajo de la papa elegida, aunque no sea la primera de la lista', () => {
    const lines = buildModLines([
      { group: g('Potatoes or Side', 3), options: [o('French Fries')] },
      {
        group: g('Cheese on Potatoes', 4, {
          depends_on_option_id: 'Home Fries',
          depends_on_option_ids: ['Home Fries', 'French Fries'],
          ticket_label: 'with {option} cheese',
          ticket_layout: 'indent',
        }),
        options: [o('Swiss', 1.5)],
      },
      { group: g('Side of Meat', 80, { ticket_label: 'Side {option}' }), options: [o('Canadian Bacon', 8.45)] },
      {
        group: g('Side Canadian Bacon Style', 83, { depends_on_option_id: 'Canadian Bacon', ticket_layout: 'inline' }),
        options: [o('Crispy')],
      },
    ]);
    expect(lines).toEqual([
      { text: 'French Fries', price: 0, indent: false },
      { text: 'with Swiss cheese', price: 1.5, indent: true },
      { text: 'Side Canadian Bacon / Crispy', price: 8.45, indent: false },
    ]);
  });
});

// Pedro 2026-11-20: "Pastrami or Corned Beef Omelette" + Pastrami salía con "Pastrami" chico
// debajo; el plato tiene que llamarse por lo que se pidió. Los 10 casos reales de Buccaneer.
describe('nameWithChoice — el plato se llama por la alternativa elegida', () => {
  const cases: [string, string, string[], string][] = [
    ['Pastrami or Corned Beef Omelette', 'Pastrami', ['Pastrami', 'Corned Beef'], 'Pastrami Omelette'],
    ['Pastrami or Corned Beef Omelette', 'Corned Beef', ['Pastrami', 'Corned Beef'], 'Corned Beef Omelette'],
    ['Corned Beef or Pastrami Sandwich', 'Pastrami', ['Corned Beef', 'Pastrami'], 'Pastrami Sandwich'],
    ['Ham, Bacon or Sausage Omelette', 'Bacon', ['Ham', 'Bacon', 'Sausage'], 'Bacon Omelette'],
    ['Cereal with Seasonal Berries or Fruit Salad', 'Fruit Salad', ['Seasonal Berries', 'Fruit Salad'], 'Cereal with Fruit Salad'],
    ['Iced Coffee or Iced Tea', 'Iced Tea', ['Iced Coffee', 'Iced Tea'], 'Iced Tea'],
    ['Danish Pastry or Apple Turnover', 'Apple Turnover', ['Danish Pastry', 'Apple Turnover'], 'Apple Turnover'],
    ['Sundae with Nuts or Fruit', 'Fruit', ['Nuts', 'Fruit'], 'Sundae with Fruit'],
    ['Tomato or V8 Juice', 'Tomato Juice', ['Tomato Juice', 'V8 Juice'], 'Tomato Juice'],
    ['Tomato or V8 Juice', 'V8 Juice', ['Tomato Juice', 'V8 Juice'], 'V8 Juice'],
    ['Bacon, Sausage, Ham or Turkey Sausage', 'Ham', ['Bacon', 'Sausage', 'Ham', 'Turkey Sausage'], 'Ham'],
    ['Bacon, Sausage, Ham or Turkey Sausage', 'Turkey Sausage', ['Bacon', 'Sausage', 'Ham', 'Turkey Sausage'], 'Turkey Sausage'],
    ['Turkey Bacon or Canadian Bacon', 'Canadian Bacon', ['Turkey Bacon', 'Canadian Bacon'], 'Canadian Bacon'],
    ['Tacos de pollo o res', 'Res', ['Pollo', 'Res'], 'Tacos de Res'],
  ];
  for (const [name, chosen, alts, want] of cases) {
    it(`${name} + ${chosen} → ${want}`, () => expect(nameWithChoice(name, chosen, alts)).toBe(want));
  }

  it('si las opciones no están en el nombre, no toca nada', () => {
    expect(nameWithChoice('Corned Beef or Pastrami Sandwich', 'Rye', ['White', 'Whole Wheat', 'Rye'])).toBeNull();
    expect(nameWithChoice('Cheeseburger', 'Deluxe — lettuce, tomato & choice of side', ['Regular', 'Deluxe — lettuce, tomato & choice of side'])).toBeNull();
    // Están en el nombre pero no como lista de alternativas.
    expect(nameWithChoice('Bacon Egg and Cheese with Ham', 'Ham', ['Bacon', 'Ham'])).toBeNull();
  });

  it('de punta a punta: la línea sale del ticket y el nombre cambia; el recargo no se pierde', () => {
    const lines = buildModLines([
      { group: g('Which meat would you like?', 0), options: [o('Pastrami', 1)], allOptions: ['Pastrami', 'Corned Beef'] },
      { group: g('Would you like extra eggs?', 1), options: [o('Add 1 Egg', 1.25)], allOptions: ['Add 1 Egg', 'Add 2 Eggs'] },
    ]);
    // Guardado en order_items.modifier_lines y leído de vuelta (Counter, ticket, KDS, mails).
    const stored = orderItemModLines({ modifier_lines: JSON.parse(JSON.stringify(lines)) });
    expect(withTitle('Pastrami or Corned Beef Omelette', stored)).toEqual({
      name: 'Pastrami Omelette',
      lines: [expect.objectContaining({ text: 'Add 1 Egg', price: 1.25 })],
      price: 1,
    });
  });

  it('pedidos viejos sin la marca: igual que antes', () => {
    const r = withTitle('Pastrami or Corned Beef Omelette', [{ text: 'Pastrami', price: 0, indent: false }]);
    expect(r.name).toBe('Pastrami or Corned Beef Omelette');
    expect(r.lines).toHaveLength(1);
  });
});

// Pedro 2026-11-26: el KDS decía "Bacon" aunque el cliente lo pidió crispy, y "Regular"
// en la cocción de la carne era ruido. El Regular de las burgers sí se queda.
describe('cocción de la carne elegida', () => {
  const meat = g('Which meat would you like?', 0, { is_required: true });
  const cook = g('How would you like your bacon?', 1, { ticket_layout: 'inline', is_required: true, depends_on_option_id: 'Bacon' });
  const alts = ['Bacon', 'Sausage', 'Ham', 'Turkey Sausage'];
  const order = (how: string, of = alts) => orderItemModLines({ modifier_lines: JSON.parse(JSON.stringify(buildModLines([
    { group: meat, options: [o('Bacon')], allOptions: of },
    { group: cook, options: [o(how)], allOptions: ['Soft', 'Regular', 'Crispy', 'Extra Crispy'] },
  ]))) });

  it('la cocción queda en el nombre del plato', () => {
    expect(withTitle('Side of Bacon, Sausage, Ham or Turkey Sausage', order('Crispy')))
      .toEqual({ name: 'Side of Bacon / Crispy', lines: [], price: 0 });
    expect(withTitle('Ham, Bacon or Sausage Omelette', order('Extra Crispy', ['Ham', 'Bacon', 'Sausage'])).name).toBe('Bacon Omelette / Extra Crispy');
  });

  it('Regular no se escribe', () => {
    expect(withTitle('Side of Bacon, Sausage, Ham or Turkey Sausage', order('Regular')).name).toBe('Side of Bacon');
  });

  it('el Regular de la burger (pregunta del plato) se sigue escribiendo', () => {
    const style = g('Regular or Deluxe?', 0, { ticket_layout: 'inline' });
    expect(withTitle('Cheeseburger', buildModLines([{ group: style, options: [o('Regular')] }])).name).toBe('Cheeseburger Regular');
  });
});

describe('buildModLines — lo que el plato ya trae no se escribe (ORD-261202-006)', () => {
  const def = (id: string, price = 0) => ({ ...o(id, price), is_default: true });
  const style = g('Regular or Deluxe?', 0, { ticket_layout: 'inline' });
  const fries = g('Comes with French fries. Want to swap?', 1, { depends_on_option_id: 'Deluxe — lettuce, tomato & choice of side' });
  const cheese = g('Comes with American cheese. Want to swap?', 3, { ticket_label: 'Cheese: {option}' });
  const meat = g('Comes with bacon. Want to swap?', 4, { ticket_label: 'Meat: {option}' });
  const cook = g('How do you want it cooked?', 2);
  const extra = g('Anything extra?', 9, { is_required: false, ticket_label: 'Add {option}' });

  it('Bacon Cheeseburger Deluxe con American y Bacon de siempre: solo el punto y el agregado', () => {
    const lines = buildModLines([
      { group: style, options: [o('Deluxe — lettuce, tomato & choice of side', 4)] },
      { group: cook, options: [o('Medium Well')] },
      { group: cheese, options: [def('American')], allOptions: ['Cheddar', 'American'] },
      { group: meat, options: [def('Bacon')], allOptions: ['Bacon', 'Turkey Bacon'] },
      { group: fries, options: [def('French Fries')] },
      { group: extra, options: [o('Egg', 1.25)] },
    ]);
    expect(lines.map((l) => l.text)).toEqual(['Deluxe', 'Medium Well', 'Add Egg']);
    expect(linesTotal(lines)).toBe(5.25);
  });

  it('lo que sí cambió se escribe', () => {
    expect(buildModLines([
      { group: cheese, options: [o('Swiss')] },
      { group: meat, options: [o('Turkey Bacon', 0.7)] },
      { group: fries, options: [o('Onion Rings', 1.5)] },
    ]).map((l) => l.text)).toEqual(['Cheese: Swiss', 'Meat: Turkey Bacon', 'Onion Rings instead of French fries']);
  });

  it('si de la estándar cuelga algo, se escribe para que se entienda', () => {
    const onFries = g('Cheese on your fries', 5, { depends_on_option_id: 'French Fries', ticket_label: 'with {option} cheese' });
    const crispy = g('Bacon: how crispy?', 6, { depends_on_option_id: 'Bacon', ticket_layout: 'inline' });
    expect(buildModLines([
      { group: style, options: [o('Deluxe — lettuce, tomato & choice of side', 4)] },
      { group: fries, options: [def('French Fries')] },
      { group: onFries, options: [o('American', 1.5)] },
      { group: meat, options: [def('Bacon')] },
      { group: crispy, options: [o('Crispy')] },
    ]).map((l) => l.text)).toEqual(['Deluxe', 'Meat: Bacon / Crispy', 'French Fries', 'with American cheese']);
  });

  it('las preguntas sin estándar ("Which dressing?") siguen escribiendo la elegida', () => {
    expect(buildModLines([
      { group: g('Which dressing? It comes on the side', 0, { ticket_label: '{option} dressing' }), options: [def('Italian')] },
    ]).map((l) => l.text)).toEqual(['Italian dressing']);
  });
});

// Pedro 2026-12-08: "si un plato lleva queso, que no diga queso bien abajo sino justo debajo".
// El ticket va en el orden en que la cocina arma el plato.
describe('buildModLines — orden de cocina', () => {
  const opt = (n: string) => o(n);
  const req = (name: string, sort: number, extra: Partial<LineSelection['group']> = {}) => g(name, sort, { is_required: true, ...extra });
  const add = (name: string, sort: number, extra: Partial<LineSelection['group']> = {}) => g(name, sort, { is_required: false, ...extra });
  const show = (lines: ReturnType<typeof buildModLines>) => lines.map((l) => `${l.indent ? '  ' : ''}${l.text}`);

  it('Two Eggs with Meat: el queso va debajo de los huevos, no del huevo extra (pedido del 2026-12-05)', () => {
    expect(show(buildModLines([
      { group: req('Which meat?', 0, { ticket_label: '{option}' }), options: [opt('Bacon')] },
      { group: req('How do you want your eggs?', 4, { ticket_label: 'Eggs: {option}' }), options: [opt('Scrambled')] },
      { group: add('Extra eggs', 5), options: [opt('Add 1 Egg (3 total)')] },
      { group: add('Make it egg whites', 6), options: [opt('Egg Whites')] },
      { group: add('Cheese on your eggs', 7, { ticket_label: 'with {option} cheese', ticket_layout: 'indent' }), options: [opt('American')] },
      { group: add('Comes with white toast. Want to swap?', 9), options: [opt('Rye Toast')] },
      { group: add('Comes with home fries. Want to swap?', 11), options: [opt('French Fries')] },
    ]))).toEqual(['Bacon', 'Eggs: Scrambled', '  with American cheese', 'Add 1 Egg (3 total)', 'Egg Whites', 'French Fries instead of home fries', 'Rye Toast']);
  });

  it('burger Deluxe: el punto de la carne arriba, las papas con su queso abajo', () => {
    const lines = buildModLines([
      { group: req('Regular or Deluxe?', 1, { ticket_layout: 'inline' }), options: [opt('Deluxe')] },
      { group: req('How do you want it cooked?', 2), options: [opt('Medium Well')] },
      { group: req('Comes with French fries. Want to swap?', 6, { depends_on_option_id: 'Deluxe' }), options: [opt('Waffle Fries')] },
      { group: add('Cheese on your fries', 7, { depends_on_option_id: 'Waffle Fries', ticket_label: 'with {option} cheese', ticket_layout: 'indent' }), options: [opt('Cheddar')] },
      { group: add('Anything extra?', 90, { ticket_label: 'Add {option}' }), options: [opt('Avocado')] },
    ]);
    expect(show(lines)).toEqual(['Deluxe', 'Medium Well', 'Add Avocado', 'Waffle Fries instead of French fries', '  with Cheddar cheese']);
  });

  it('omelette: lo de adentro primero (egg whites arriba), después papa, pan y lo aparte', () => {
    expect(show(buildModLines([
      { group: add('Comes with home fries. Want to swap?', 10), options: [opt('Mashed Potatoes')] },
      { group: add('Comes with white toast. Want to swap?', 20), options: [opt('7 Grain Toast')] },
      { group: add('Add vegetables', 41, { ticket_label: 'Add {option}' }), options: [opt('Onions')] },
      { group: add('Make it egg whites', 61), options: [opt('Egg Whites')] },
      { group: add('Add a pancake or French toast', 200, { ticket_label: '1 Piece of {option}' }), options: [opt('Pancake')] },
    ]))).toEqual(['Egg Whites', 'Add Onions', 'Mashed Potatoes instead of home fries', '7 Grain Toast', '1 Piece of Pancake']);
  });

  it('"Cheese on your fries" sin depender de nada cuelga de las papas aunque sean las de siempre', () => {
    expect(show(buildModLines([
      { group: req('Comes with French fries. Want to swap?', 5), options: [{ id: 'ff', name: 'French Fries', is_default: true }] },
      { group: req('How do you want it cooked?', 2), options: [opt('Medium')] },
      { group: add('Cheese on your fries', 10, { ticket_label: 'with {option} cheese', ticket_layout: 'indent' }), options: [opt('Swiss')] },
    ]))).toEqual(['Medium', 'French Fries', '  with Swiss cheese']);
  });
});

// Pedro 2026-12-09: "Fruit Salad" en el ticket de un omelette, y el de la barra no sabía
// si iba en lugar de las home fries o además.
describe('buildModLines — acompañante cambiado: dice qué reemplaza', () => {
  const hf = g('Comes with home fries. Want to swap?', 10, { is_required: false });
  const dressing = g('Which dressing? It comes on the side', 11, {
    is_required: true, ticket_label: '{option} dressing', ticket_layout: 'inline', depends_on_option_id: 'Salad',
  });
  const show = (lines: ReturnType<typeof buildModLines>) => lines.map((l) => `${l.indent ? '  ' : ''}${l.text}`);

  it('Fruit Salad en lugar de las home fries', () => {
    expect(show(buildModLines([{ group: hf, options: [o('Fruit Salad')] }]))).toEqual(['Fruit Salad instead of home fries']);
  });

  it('Salad con su aderezo: el aderezo va debajo, no pegado al "instead of"', () => {
    expect(show(buildModLines([
      { group: hf, options: [o('Salad')] },
      { group: dressing, options: [{ id: 'Italian', name: 'Italian', is_default: true }] },
    ]))).toEqual(['Salad instead of home fries', '  Italian dressing']);
  });

  it('sin cambiar (Home Fries de siempre) no se escribe nada', () => {
    expect(buildModLines([{ group: hf, options: [{ id: 'Home Fries', name: 'Home Fries', is_default: true }] }])).toEqual([]);
  });

  it('la ensalada de la casa por fruta (Avocado Toast)', () => {
    expect(show(buildModLines([
      { group: g('Comes with a house salad. Want fruit instead?', 3), options: [o('Fruit Salad')] },
    ]))).toEqual(['Fruit Salad instead of house salad']);
  });

  it('pan, queso y carne cambiados quedan como estaban', () => {
    expect(show(buildModLines([
      { group: g('Comes with white toast. Want to swap?', 9), options: [o('Rye Toast')] },
      { group: g('Comes with American cheese. Want to swap?', 2, { ticket_label: 'Cheese: {option}' }), options: [o('Swiss')] },
    ]))).toEqual(['Cheese: Swiss', 'Rye Toast']);
  });

  it('la sopa o ensalada de la cena no es un cambio: sigue igual', () => {
    expect(show(buildModLines([
      { group: g('Soup or salad?', 1, { is_required: true }), options: [o('Tossed Salad')] },
    ]))).toEqual(['Tossed Salad']);
  });
});

describe('buildModLines — qué se resalta en el ticket (key, Pedro 2026-12-16)', () => {
  const EGGS = ['Over Easy', 'Over Hard', 'Scrambled', 'Sunny Side Up', 'Poached'];
  const BACON = ['Regular', 'Crispy', 'Extra Crispy', 'Soft'];
  const SAUSAGE = ['Regular', 'Split', 'Well Done'];
  const DONENESS = ['Rare', 'Medium Rare', 'Medium', 'Medium Well', 'Well Done'];
  const keys = (lines: ReturnType<typeof buildModLines>) => lines.filter((l) => l.key).map((l) => l.text);

  it('el ticket del 001: solo los huevos y el bacon agregado', () => {
    const lines = buildModLines([
      { group: g('How do you want your eggs?', 0, { ticket_label: 'Eggs: {option}' }), options: [o('Scrambled')], allOptions: EGGS },
      { group: g('Extra eggs', 2, { is_required: false }), options: [o('Add 1 Egg (3 total)', 1.25)] },
      { group: g('Make it egg whites', 3, { is_required: false }), options: [o('Egg Whites', 1.25)] },
      { group: g('Add meat', 10, { is_required: false }), options: [o('Add Bacon', 3)] },
      { group: g('Bacon: how crispy?', 11, { depends_on_option_id: 'Add Bacon', ticket_layout: 'inline' }), options: [o('Crispy')], allOptions: BACON },
      { group: g('Add a pancake', 30, { is_required: false }), options: [o('1 Piece of Pancake', 3.95)] },
    ]);
    expect(keys(lines)).toEqual(['Eggs: Scrambled', 'Add Bacon / Crispy']);
  });

  it('bacon agregado con Regular (no se escribe) igual se resalta', () => {
    const lines = buildModLines([
      { group: g('Add meat', 10, { is_required: false }), options: [o('Add Sausage', 3)] },
      { group: g('Sausage: how cooked?', 11, { depends_on_option_id: 'Add Sausage', ticket_layout: 'inline' }), options: [o('Regular')], allOptions: SAUSAGE },
    ]);
    expect(keys(lines)).toEqual(['Add Sausage']);
  });

  it('"Add 2 Eggs / Eggs: Scrambled" en los pancakes se resalta', () => {
    const lines = buildModLines([
      { group: g('Add eggs', 5, { is_required: false, ticket_label: 'Add {option}' }), options: [o('2 Eggs', 2.5)] },
      { group: g('How do you want your eggs?', 6, { depends_on_option_id: '2 Eggs', ticket_layout: 'inline', ticket_label: 'Eggs: {option}' }), options: [o('Scrambled')], allOptions: EGGS },
    ]);
    expect(keys(lines)).toEqual(['Add 2 Eggs / Eggs: Scrambled']);
  });

  it('el punto suelto no: steak, side de carne aparte, carne del plato', () => {
    const lines = buildModLines([
      { group: g('How do you want it cooked?', 0), options: [o('Medium Well')], allOptions: DONENESS },
      { group: g('Choose your meat', 1), options: [o('Bacon')], allOptions: ['Ham', 'Bacon', 'Sausage'] },
      { group: g('Bacon: how crispy?', 2, { depends_on_option_id: 'Bacon', ticket_layout: 'inline' }), options: [o('Crispy')], allOptions: BACON },
      { group: g('Add an extra side of meat', 50, { is_required: false, ticket_label: 'Side of {option}', ticket_layout: 'plate' }), options: [o('Sausage', 6.95)] },
      { group: g('Side of sausage: how cooked?', 51, { depends_on_option_id: 'Sausage', ticket_layout: 'cook' }), options: [o('Split')], allOptions: SAUSAGE },
    ]);
    expect(lines.map((l) => l.text)).toEqual(['Medium Well', 'Bacon / Crispy', 'Side of Sausage', 'Split']);
    expect(keys(lines)).toEqual([]);
  });

  it('una sauce Mild/Medium no es punto de carne; carne agregada sin pregunta de punto tampoco', () => {
    const lines = buildModLines([
      { group: g('Add', 1, { is_required: false }), options: [o('Add Chopped Bacon', 2)] },
      { group: g('Wings', 2, { is_required: false }), options: [o('Add Wings', 5)] },
      { group: g('Sauce', 3, { depends_on_option_id: 'Add Wings', ticket_layout: 'inline' }), options: [o('Medium')], allOptions: ['Mild', 'Medium', 'Hot'] },
    ]);
    expect(keys(lines)).toEqual([]);
  });

  it('el flag viaja en modifier_lines y vuelve con orderItemModLines', () => {
    const back = orderItemModLines({ modifier_lines: [{ text: 'Eggs: Scrambled', price: 0, indent: false, key: true }, { text: 'Home Fries', price: 0, indent: false }] });
    expect(back.map((l) => !!l.key)).toEqual([true, false]);
  });
});
