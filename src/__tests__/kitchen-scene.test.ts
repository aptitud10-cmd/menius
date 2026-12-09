import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { dishCategory, planScene, houseNumberOf, boxingCopy, categorySpec, DISH_CATEGORIES, PACKAGING_DEFAULT, type KitchenSceneId } from '@/lib/kitchen-scene';
import { drawScene, bagLines, CLAM_FILLS, CONTENT_FILLS, type DrawInput } from '@/components/public/kitchenSceneDraw';
import { getStoreOverrides } from '@/lib/store-overrides';

describe('dishCategory (nombre del plato → categoría)', () => {
  it.each([
    ['Cheeseburger Deluxe', 'burgers'],
    ['Bacon Cheeseburger', 'burgers'],
    ['Chicken Noodle Soup', 'soups'],
    ['Chocolate Shake', 'shakes'],
    ['Milkshake', 'shakes'],
    ['Coffee', 'coffee'],
    ['Café con leche', 'coffee'],
    ['Iced Tea', 'soda'],
    ['Buttermilk Pancakes', 'pancakes'],
    ['Pancakes with 2 Eggs', 'pancakes'],
    ['French Toast', 'french-toast'],
    ['Western Omelette', 'omelettes'],
    ['Two Eggs Any Style', 'eggs'],
    ['Grilled Cheese', 'hot-sandwiches'],
    ['French Fries', 'fries'],
    ['Steak', 'steaks'],
    ['Greek Salad', 'salads'],
    ['Cheesecake', 'cakes'],
    ['Mystery Platter', 'other'],
  ])('%s → %s', (name, cat) => {
    expect(dishCategory(name)).toBe(cat);
  });
});

describe('dishCategory con la categoría del menú (nombres reales de Buccaneer)', () => {
  it.each([
    // el nombre no dice nada → manda la categoría
    ['Lumberjack', 'Buttermilk Pancakes', 'pancakes'],
    ['Chicken Marsala', 'Sautéed Specialties', 'sauteed'],
    ['Piña Colada', 'Specialty Drinks', 'cocktails'],
    ['Corona', 'Beer Selection', 'beer'],
    ['Merlot', 'Wine Selection', 'wine'],
    ['Shirley Temple', 'Coffee, Tea & Soft Drinks', 'soda'],
    ['Alpine Chicken', 'Chicken Breast Sandwiches', 'hot-sandwiches'],
    // el nombre manda aunque haya categoría
    ['Two Eggs with Meat', 'Farm Fresh Eggs', 'eggs'],
    ['Fried Chicken N\' Waffle', 'Belgian Waffles', 'waffles'],
    ['Roast Beef & Swiss Club', 'Triple Decker Clubs', 'hot-sandwiches'],
    ['Egg Cream', 'From the Fountain', 'shakes'],
    ['Grilled American Cheese', 'Classic Cheese Sandwiches', 'hot-sandwiches'],
    ['Grilled Swiss with Tomatoes', 'Classic Cheese Sandwiches', 'hot-sandwiches'],
    ['Hand-Rolled Water Bagel', 'Hand Rolled Water Bagels', 'bagels'],
    // lo que antes no se reconocía (cocina vacía) o caía mal por el orden de las reglas
    ['Roast Young Turkey', 'Entrees', 'roast'],
    ['Chicken Quesadillas', 'Appetizers', 'quesadillas'],
    ['Eggplant Parmigiana', 'Italian Specialties', 'parm'],
    ['Belgian Waffle Sundae', 'Belgian Waffles', 'waffles'],
    ['Mini Crab Cakes', 'Appetizers', 'crab-cakes'],
    ['Seafood Combination', 'Seafood', 'seafood'],
    ['Waffle Fries', 'Side Orders', 'fries'],
    ['T-Bone Steak', null, 'steaks'],
    // ni nombre ni categoría → plato servido del baño maría (nunca la plancha vacía)
    ['Lumberjack', null, 'pancakes'],
  ])('%s (%s) → %s', (name, category, cat) => {
    expect(dishCategory(name, category)).toBe(cat);
  });

  it('el Lumberjack de la prueba de Pedro cocina en la plancha y lleva pancakes en la caja', () => {
    const p = planScene([{ name: 'Lumberjack', qty: 1, category: 'Buttermilk Pancakes' }]);
    expect(p.stations).toEqual(['griddle']);
    expect(p.primary).toBe('griddle');
    expect(p.bagged).toEqual([{ pack: 'clam', fill: 'pancakeStack' }]);
  });

  it('huevos, omelette y sándwiches ya no van en caja vacía', () => {
    const p = planScene([{ name: 'Two Eggs with Meat', qty: 1 }, { name: 'Western Omelette', qty: 1 }, { name: 'BLT', qty: 1 }]);
    expect(p.bagged.map((u) => u.fill)).toEqual(['eggsPlate', 'omelettePlate', 'sandwichHalves']);
  });
});

describe('planScene', () => {
  it('burgers + shake: plancha y barra, 2 cajas en la bolsa, el batido al lado', () => {
    const p = planScene([{ name: 'Cheeseburger Deluxe', qty: 2 }, { name: 'Chocolate Shake', qty: 1 }]);
    expect(p.stations).toEqual(['griddle', 'bar']);
    expect(p.bagged.map((u) => u.pack)).toEqual(['clam', 'clam']);
    expect(p.bagged[0].fill).toBe('burgerPlate');
    expect(p.drinks.map((u) => u.pack)).toEqual(['shakeCup']);
    expect(p.moreUnits).toBe(0);
    expect(p.primary).toBe('griddle');
  });
  it('sopa + pancakes + café: plancha, olla y barra; quart + caja; vaso caliente', () => {
    const p = planScene([{ name: 'Chicken Noodle Soup', qty: 1 }, { name: 'Buttermilk Pancakes', qty: 1 }, { name: 'Coffee', qty: 1 }]);
    expect(p.stations).toEqual(['griddle', 'kettle', 'bar']);
    expect(p.bagged.map((u) => u.pack)).toEqual(['quart', 'clam']);
    expect(p.drinks.map((u) => u.pack)).toEqual(['hotCup']);
  });
  it('máximo 3 estaciones / 3 envases / 2 bebidas, el resto va en "+N"', () => {
    const p = planScene([
      { name: 'Burger', qty: 4 }, { name: 'Soup', qty: 1 }, { name: 'Steak', qty: 1 }, { name: 'Fries', qty: 1 }, { name: 'Salad', qty: 1 },
      { name: 'Coffee', qty: 3 },
    ]);
    expect(p.stations).toHaveLength(3);
    expect(p.moreStations).toBe(3);
    expect(p.bagged).toHaveLength(3);
    expect(p.drinks).toHaveLength(2);
    expect(p.moreUnits).toBe(5 + 1);
  });
  it('solo bebidas frías: la máquina de sodas sirve y salen los vasos, nada en la bolsa', () => {
    const p = planScene([{ name: 'Coke', qty: 2 }]);
    expect(p.stations).toEqual(['drinks']);
    expect(p.bagged).toHaveLength(0);
    expect(p.drinks.map((u) => u.pack)).toEqual(['coldCup', 'coldCup']);
  });
  it('lo que no se reconoce va al baño maría con un plato servido', () => {
    const p = planScene([{ name: 'Mystery Platter', qty: 1 }]);
    expect(p.stations).toEqual(['steam']);
    expect(p.bagged).toEqual([{ pack: 'clam', fill: 'mixedPlate' }]);
  });
});

describe('houseNumberOf', () => {
  it('toma el número de la dirección real', () => {
    expect(houseNumberOf('39-15 111th St, Corona, NY 11368')).toBe('39-15');
    expect(houseNumberOf('1200 Main St')).toBe('1200');
    expect(houseNumberOf('Calle 10 # 4-20')).toBeNull();
    expect(houseNumberOf(null)).toBeNull();
  });
});

describe('drawScene', () => {
  const base = (over: Partial<DrawInput> = {}): DrawInput => ({
    scene: 'plating', delivery: false, plan: planScene([{ name: 'Cheeseburger Deluxe', qty: 2 }, { name: 'Chocolate Shake', qty: 1 }]),
    pk: PACKAGING_DEFAULT, restaurantName: 'Buccaneer Diner', logoUrl: null, label: 'ANA', num: '042', pickedTime: '8:06',
    houseNumber: '39-15', en: true, confetti: false, ...over,
  });
  const scenes: KitchenSceneId[] = ['wait', 'kitchen', 'plating', 'up', 'home', 'curb', 'door', 'handed'];

  it('solo bebidas: portavasos en vez de bolsa (el helado en copa no cuenta como bebida)', () => {
    const drinks = planScene([{ name: 'Orange Juice', category: 'Beverages', qty: 1 }, { name: 'Coffee', qty: 2 }]);
    expect(drinks.drinksOnly).toBe(true);
    expect(planScene([{ name: 'Hot Fudge Sundae', qty: 1 }]).drinksOnly).toBe(false);
    expect(planScene([{ name: 'Coke', qty: 1 }, { name: 'French Fries', qty: 1 }]).drinksOnly).toBe(false);
    const pk = { bag: 'plastic-white', print: 'thank-you', containers: 'kraft' } as const;
    for (const scene of ['plating', 'up', 'home'] as const) {
      expect(drawScene(base({ scene, pk }))).toMatch(/THANK/);
      const svg = drawScene(base({ scene, pk, plan: drinks }));
      expect(svg).not.toMatch(/THANK/);
      expect(svg).not.toMatch(/undefined|NaN/);
    }
    expect(drawScene(base({ scene: 'up', plan: drinks }))).toMatch(/>ANA</);
  });

  it.each(scenes)('dibuja la escena %s solo una vez y con sus ids prefijados', (scene) => {
    const svg = drawScene(base({ scene }));
    expect(svg.length).toBeGreaterThan(1000);
    expect(svg).not.toMatch(/\bid="(?!ks-)/);
    expect(svg).not.toContain('undefined');
    expect(svg).not.toContain('NaN');
  });

  it('escapa el nombre del cliente y del restaurante', () => {
    const svg = drawScene(base({ scene: 'curb', label: '<B>"X"', restaurantName: 'Tom & <Jerry>' }));
    expect(svg).not.toContain('<B>');
    expect(svg).not.toContain('<JERRY>');
    expect(svg).toContain('&amp;');
  });

  it('nunca dibuja "I LOVE NY": el corazón va solo', () => {
    const svg = drawScene(base({ scene: 'up', pk: { bag: 'paper-white', print: 'heart', containers: 'foam' } }));
    expect(svg).not.toMatch(/LOVE|\bNY\b|❤/);
  });

  it('Buccaneer = bolsa THANK YOU; sin override = kraft con el nombre del restaurante', () => {
    const bucc = getStoreOverrides('buccaneer').trackerPackaging;
    expect(bucc).toEqual({ bag: 'plastic-white', print: 'thank-you', containers: 'kraft' });
    expect(drawScene(base({ scene: 'up', pk: bucc ?? PACKAGING_DEFAULT }))).toContain('THANK');
    const plain = drawScene(base({ scene: 'up', restaurantName: 'La Esquina' }));
    expect(plain).not.toContain('THANK');
    expect(plain).toContain('ESQUINA');
  });

  it('recogido sin toque real: el sello va sin hora', () => {
    expect(drawScene(base({ scene: 'home', pickedTime: '8:06' }))).toContain('8:06');
    expect(drawScene(base({ scene: 'home', pickedTime: null }))).not.toContain('8:06');
  });

  it('en español las letras de la escena van en español', () => {
    const svg = drawScene(base({ scene: 'home', en: false }));
    expect(svg).toContain('RECOGIDO');
    expect(svg).not.toContain('PICKED');
  });
  it('un nombre largo en la fachada no choca con la caja de la bici (Panadería La Esperanza)', () => {
    for (const restaurantName of ['Panadería La Esperanza', 'Buccaneer Diner', 'Taquería El Sol', 'Restaurante Mariscos Don Chepe']) {
      const svg = drawScene(base({ scene: 'curb', restaurantName }));
      // the red storefront lettering = the fitted runs with fill RED and a textLength
      const runs = [...svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" textLength="([\d.]+)"[^>]*class="cd"[^>]*>/g)]
        .filter((r) => Number(r[1]) < 200); // the window lettering (the box's HOT label sits further right)
      expect(runs.length).toBeGreaterThan(0);
      for (const r of runs) expect(Number(r[1]) + Number(r[2])).toBeLessThanOrEqual(262.5);
    }
    const two = drawScene(base({ scene: 'curb', restaurantName: 'Panadería La Esperanza' }));
    expect(two).toMatch(/>LA<\/text>/);
    expect(two).toMatch(/>ESPERANZA<\/text>/);
  });
});

describe('"casi listo" del ticket = empacando para llevar, nunca emplatando', () => {
  it('textos de abg5 en inglés y en español', () => {
    expect(boxingCopy(true, true, 'Buccaneer Diner')).toEqual({
      headline: 'Almost ready — head over!',
      lead: "They're boxing it up to go. Good time to head to Buccaneer Diner.",
      stamp: 'Boxing it up',
    });
    expect(boxingCopy(true, false, 'X')).toMatchObject({ headline: 'Almost ready', lead: "They're boxing it up to go.", stamp: 'Boxing it up' });
    expect(boxingCopy(false, true, 'La Esquina')).toMatchObject({ stamp: 'Empacando', lead: 'Lo están empacando para llevar. Buen momento para salir hacia La Esquina.' });
    for (const en of [true, false]) for (const pickup of [true, false]) {
      expect(JSON.stringify(boxingCopy(en, pickup, 'R'))).not.toMatch(/plat|emplat/i);
    }
  });
  it('solo bebidas: el texto habla de tapas, no de empacar', () => {
    expect(boxingCopy(true, true, 'R', true)).toEqual({
      headline: 'Almost ready — head over!',
      lead: 'Your drinks are getting their lids. Good time to head to R.',
      stamp: 'Lids on',
    });
    expect(boxingCopy(false, false, 'R', true)).toMatchObject({ stamp: 'Tapando', lead: 'Les están poniendo la tapa a tus bebidas.' });
    for (const en of [true, false]) for (const pickup of [true, false]) {
      expect(JSON.stringify(boxingCopy(en, pickup, 'R', true))).not.toMatch(/box|empac|embols|plat/i);
    }
  });
  it('ningún texto visible del seguimiento dice Plating / Emplatando', () => {
    for (const f of ['components/public/OrderTracker.tsx', 'components/public/KitchenScene.tsx', 'components/public/kitchenSceneDraw.ts']) {
      const src = readFileSync(path.join(__dirname, '..', f), 'utf8');
      expect(src, f).not.toMatch(/Plating|Emplatand|emplatand|PLATING/);
    }
  });
});

describe('bagLines', () => {
  it('no pierde palabras de un nombre largo', () => {
    expect(bagLines('La Casa del Sabor')).toEqual(['LA CASA', 'DEL SABOR']);
    expect(bagLines('The Grill House')).toEqual(['THE', 'GRILL', 'HOUSE']);
    expect(bagLines('Taquería El Rey de los Tacos').join(' ')).toBe('TAQUERÍA EL REY DE LOS TACOS');
    expect(bagLines('Taquería El Rey de los Tacos').length).toBeLessThanOrEqual(3);
    expect(bagLines('Buccaneer')).toEqual(['BUCCANEER']);
  });
});

describe('menú real completo de Buccaneer (504 platos, 2026-12-09): ninguno deja la cocina ni la caja vacías', () => {
  const menu = JSON.parse(readFileSync(path.join(__dirname, 'fixtures', 'buccaneer-menu-2026-12-09.json'), 'utf8')) as Array<[string, string | null]>;
  const input = (name: string, category: string | null, scene: KitchenSceneId): DrawInput => ({
    scene, delivery: false, plan: planScene([{ name, qty: 1, category }]), pk: PACKAGING_DEFAULT, restaurantName: 'Buccaneer Diner',
    logoUrl: null, label: 'ANA', num: '042', pickedTime: null, houseNumber: null, en: true, confetti: false,
  });

  it('cada categoría tiene un dibujo de lo que va adentro de su envase', () => {
    for (const c of DISH_CATEGORIES) {
      const { pack, fill } = categorySpec(c);
      if (pack === 'clam') expect(CLAM_FILLS.has(fill), `${c} → ${fill}`).toBe(true);
      if (pack === 'quart' || pack === 'cup') expect(fill === 'qSoup' || CONTENT_FILLS.has(fill), `${c} → ${fill}`).toBe(true);
    }
  });

  it('ningún plato del menú queda sin reconocer', () => {
    expect(menu.length).toBe(504);
    expect(menu.filter(([n, c]) => dishCategory(n, c) === 'other').map(([n]) => n)).toEqual([]);
  });

  it.each(menu)('%s (%s): se cocina algo en la línea y el envase lleva comida', (name, category) => {
    const kitchen = drawScene(input(name, category, 'kitchen'));
    const packing = drawScene(input(name, category, 'plating'));
    // algo vivo en la línea: comida que se cocina (ck), burbujas, vapor, batidora, chorro…
    expect(kitchen).toMatch(/class="(ck|bub|tin|flipP|pour|rise) a"|class="(stm|whirr)"/);
    for (const svg of [kitchen, packing]) {
      expect(svg).not.toMatch(/undefined|NaN/);
      expect(svg).not.toMatch(/\sid="(?!ks-)/);
    }
    const p = planScene([{ name, qty: 1, category }]);
    expect(p.bagged.length + p.drinks.length).toBe(1);
    if (p.bagged[0]?.pack === 'clam') expect(packing).toContain('class="ct a"');
  });
});
