import { describe, it, expect } from 'vitest';
import { addonKind, sideKind, isIngredient, isNoteOnly, menuQueryFor, isCommandOnly, matchScore, normalize, searchAddons, searchTerms, stripFillers, type SearchableOption } from '@/lib/addon-search';

const opt = (id: string, name: string, es?: string): SearchableOption => ({
  id,
  name,
  translations: es ? { es: { name: es } } : null,
});

// Agregados del buscador de una Beef Burger (catálogo POS) y sus preguntas reales.
const search = {
  id: 'g-search',
  options: [
    opt('s-ham', 'Ham', 'Jamón'),
    opt('s-turkey-bacon', 'Turkey Bacon', 'Tocino de pavo'),
    opt('s-avocado', 'Avocado', 'Aguacate'),
    opt('s-jalapenos', 'Jalapeños', 'Jalapeños'),
    opt('s-peppers', 'Peppers', 'Pimientos'),
    opt('s-mushrooms', 'Mushrooms', 'Champiñones'),
    opt('s-pepper-jack', 'Pepper Jack', 'Pepper jack'),
    opt('s-egg', 'Egg', 'Huevo'),
  ],
};
const meatGroup = {
  id: 'g-meat',
  options: [opt('m-bacon', 'Bacon'), opt('m-canadian', 'Canadian Bacon'), opt('m-ham', 'Ham')],
};
const cheeseGroup = {
  id: 'g-cheese',
  options: [opt('c-american', 'American'), opt('c-cheddar', 'Cheddar'), opt('c-swiss', 'Swiss')],
};

describe('normalize', () => {
  it('saca tildes, mayúsculas y signos', () => {
    expect(normalize('  Jalapeños! ')).toBe('jalapenos');
    expect(normalize('Champiñones')).toBe('champinones');
    expect(normalize('Lettuce & Tomato')).toBe('lettuce & tomato');
  });
});

describe('searchTerms', () => {
  it('incluye español y sinónimos', () => {
    const terms = searchTerms(opt('a', 'Avocado', 'Aguacate'));
    expect(terms).toContain('aguacate');
    expect(terms).toContain('palta');
  });
  it('el queso Pepper Jack no hereda los sinónimos de pimiento', () => {
    expect(searchTerms(opt('p', 'Pepper Jack'))).not.toContain('pimiento');
    expect(searchTerms(opt('p', 'Peppers'))).toContain('pimiento');
  });
  it('"Ham" no se activa con palabras que solo la contienen', () => {
    expect(searchTerms(opt('h', 'Graham Crackers'))).not.toContain('jamon');
  });
});

describe('matchScore', () => {
  it('encuentra en inglés, en español y con sinónimos', () => {
    expect(matchScore('avocado', opt('a', 'Avocado'))).toBeGreaterThan(0);
    expect(matchScore('aguacate', opt('a', 'Avocado'))).toBeGreaterThan(0);
    expect(matchScore('palta', opt('a', 'Avocado'))).toBeGreaterThan(0);
    expect(matchScore('tocino', opt('b', 'Bacon'))).toBeGreaterThan(0);
    expect(matchScore('hongos', opt('m', 'Mushrooms'))).toBeGreaterThan(0);
  });
  it('tolera errores de tipeo y palabras a medio escribir', () => {
    expect(matchScore('avocad', opt('a', 'Avocado'))).toBeGreaterThan(0);
    expect(matchScore('avocaod', opt('a', 'Avocado'))).toBeGreaterThan(0);
    expect(matchScore('bacn', opt('b', 'Bacon'))).toBeGreaterThan(0);
    expect(matchScore('jalapeno', opt('j', 'Jalapeños'))).toBeGreaterThan(0);
    expect(matchScore('turk bac', opt('t', 'Turkey Bacon'))).toBeGreaterThan(0);
  });
  it('singular y plural son lo mismo', () => {
    expect(matchScore('tomato', opt('t', 'Tomatoes'))).toBe(100);
    expect(matchScore('mushroom', opt('m', 'Mushrooms'))).toBe(100);
  });
  it('no inventa coincidencias', () => {
    expect(matchScore('a', opt('a', 'Avocado'))).toBe(0);
    expect(matchScore('salmon', opt('a', 'Avocado'))).toBe(0);
    expect(matchScore('pimiento', opt('p', 'Pepper Jack'))).toBe(0);
    expect(matchScore('egg', opt('b', 'Bacon'))).toBe(0);
  });
  it('lo exacto pesa más que lo aproximado', () => {
    expect(matchScore('bacon', opt('b', 'Bacon'))).toBeGreaterThan(matchScore('bacon', opt('t', 'Turkey Bacon')));
  });
});

describe('searchAddons', () => {
  it('ofrece los agregados del buscador', () => {
    const r = searchAddons('aguacate', search, [meatGroup, cheeseGroup]);
    expect(r[0]).toMatchObject({ groupId: 'g-search', inSearchGroup: true });
    expect(r[0].option.id).toBe('s-avocado');
  });

  it('"avo" trae Avocado y no Turkey ("avo" está dentro de "pavo")', () => {
    const turkey = { id: 'g-t', options: [opt('t-turkey', 'Turkey', 'Pavo'), opt('t-avocado', 'Avocado', 'Aguacate')] };
    const ids = searchAddons('avo', turkey, []).map((x) => x.option.id);
    expect(ids).toContain('t-avocado');
    expect(ids).not.toContain('t-turkey');
    // A mitad de palabra en el nombre del menú sigue andando.
    expect(matchScore('cado', opt('a', 'Avocado'))).toBeGreaterThan(0);
  });

  it('si el plato ya lo pregunta, manda a esa pregunta y no lo duplica', () => {
    const r = searchAddons('bacon', search, [meatGroup, cheeseGroup]);
    expect(r[0]).toMatchObject({ groupId: 'g-meat', inSearchGroup: false });
    // La pregunta de carnes aparece una sola vez aunque encajen Bacon y Canadian Bacon.
    expect(r.filter((m) => m.groupId === 'g-meat')).toHaveLength(1);
    // Turkey Bacon no está en la pregunta: sigue saliendo como agregado.
    expect(r.some((m) => m.option.id === 's-turkey-bacon')).toBe(true);
  });

  it('una opción del buscador con el mismo nombre que una pregunta no se repite', () => {
    const r = searchAddons('ham', search, [meatGroup]);
    expect(r.some((m) => m.option.id === 's-ham')).toBe(false);
    expect(r[0].groupId).toBe('g-meat');
  });

  it('"queso" encuentra la pregunta de quesos una vez, contando cuántas encajan', () => {
    const r = searchAddons('queso', search, [meatGroup, cheeseGroup]);
    const cheese = r.filter((m) => m.groupId === 'g-cheese');
    expect(cheese).toHaveLength(1);
    expect(cheese[0].groupMatches).toBe(3);
  });

  it('sin coincidencias o con una sola letra devuelve vacío', () => {
    expect(searchAddons('x', search, [meatGroup])).toEqual([]);
    expect(searchAddons('lobster', search, [meatGroup])).toEqual([]);
  });

  it('respeta el límite', () => {
    expect(searchAddons('e', search, []).length).toBe(0);
    expect(searchAddons('pe', search, [], 1).length).toBeLessThanOrEqual(1);
  });
});

// Pedro 2026-11-27: "a veces no se sabe qué botón oprimir". Un extra opcional del plato
// (bacon en una burger) se marca desde el buscador; una elección obligatoria (cocción)
// sigue llevando a su pregunta. Y hay platos sin buscador propio (cenas).
describe('searchAddons — extras opcionales directo, platos sin buscador', () => {
  it('cada opción de una pregunta opcional sale sola y marcable', () => {
    const r = searchAddons('bacon', search, [{ ...meatGroup, is_required: false }]);
    const meat = r.filter((m) => m.groupId === 'g-meat');
    expect(meat.length).toBeGreaterThan(1);
    expect(meat.every((m) => m.direct === true && !m.inSearchGroup)).toBe(true);
  });

  it('una pregunta obligatoria se sigue nombrando una vez, sin marcar desde acá', () => {
    const r = searchAddons('bacon', search, [{ ...meatGroup, is_required: true }]);
    const meat = r.filter((m) => m.groupId === 'g-meat');
    expect(meat).toHaveLength(1);
    expect(meat[0].direct).toBeUndefined();
  });

  it('sin grupo de buscador busca igual en las preguntas del plato', () => {
    const r = searchAddons('bacon', null, [{ ...meatGroup, is_required: false }]);
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((m) => m.groupId === 'g-meat')).toBe(true);
  });
});

// Auditoría 2026-11-29: en los chicken sandwiches "swiss" solo ofrecía queso en las
// papas, y el queso del sándwich quedaba tapado por tener el mismo nombre.
describe('searchAddons — pregunta condicional (queso en las papas)', () => {
  const dish = { id: 'g-search', options: [opt('s-swiss', 'Swiss')] };
  const fries = {
    id: 'g-fries-cheese',
    is_required: false,
    depends_on_option_id: 'o-french-fries',
    options: [opt('f-swiss', 'Swiss')],
  };

  it('no tapa el agregado del plato, y el del plato va primero', () => {
    const r = searchAddons('swiss', dish, [fries]);
    expect(r.map((m) => m.option.id)).toEqual(['s-swiss', 'f-swiss']);
    expect(r[1]).toMatchObject({ direct: true, conditional: true });
  });

  it('también con la lista nueva de dependencias', () => {
    const multi = { ...fries, depends_on_option_id: null, depends_on_option_ids: ['o-a', 'o-b'] };
    expect(searchAddons('swiss', dish, [multi])).toHaveLength(2);
  });

  it('una pregunta del plato sin condición sigue ganando sola', () => {
    const r = searchAddons('swiss', dish, [{ ...fries, depends_on_option_id: null }]);
    expect(r.map((m) => m.option.id)).toEqual(['f-swiss']);
  });
});

// Pedro 2026-11-29: "al escribir add no salía nada".
describe('searchAddons — muletillas y "add" a secas', () => {
  const paid = (id: string, name: string, es?: string) => ({ ...opt(id, name, es), price_delta: 1.25 });
  const dish = { id: 'g-search', options: [paid('s-bacon', 'Bacon', 'Tocino'), paid('s-swiss', 'Swiss')] };
  const extra = { id: 'g-extra', is_required: false, options: [paid('e-egg', 'Add 1 Egg')] };
  const removed = { id: 'g-no', is_required: false, options: [opt('n-lettuce', 'No Lettuce')] };
  const swap = {
    id: 'g-swap',
    is_required: false,
    options: [{ ...opt('w-home', 'Home Fries'), is_default: true }, paid('w-waffle', 'Waffle Fries')],
  };
  const cooking = { id: 'g-cook', is_required: true, options: [opt('c-rare', 'Rare')] };

  it.each(['add bacon', 'extra bacon', 'side of bacon', 'agregar tocino', 'con tocino'])('"%s" encuentra el bacon', (q) => {
    expect(searchAddons(q, dish, []).map((m) => m.option.id)).toContain('s-bacon');
  });

  it('quita solo las muletillas del principio y nunca deja vacío', () => {
    expect(stripFillers('Add a side of Bacon')).toBe('bacon');
    expect(stripFillers('side')).toBe('side');
    expect(isCommandOnly('Añadir')).toBe(true);
    expect(isCommandOnly('side')).toBe(false);
  });

  it('"add" o "extra" a secas muestran lo que se cobra: ni quitar, ni cambios, ni cocción', () => {
    for (const q of ['add', 'extra']) {
      const ids = searchAddons(q, dish, [extra, cooking, removed, swap], Infinity).map((m) => m.option.id);
      expect(ids.sort()).toEqual(['e-egg', 's-bacon', 's-swiss']);
    }
  });
});

describe('addonKind (extras a la vista)', () => {
  it('agrupa los extras del catálogo de Buccaneer', () => {
    for (const n of ['Ham', 'Salami', 'Sliced Turkey', 'Turkey Bacon', 'Pastrami', 'Corned Beef', 'Canadian Bacon', 'Chicken', 'Gyro Meat', 'Bacon'])
      expect(addonKind(n), n).toBe('meats');
    for (const n of ['Onions', 'Peppers', 'Mushrooms', 'Spinach', 'Scallions', 'Jalapeños', 'Avocado', 'Olives', 'Broccoli', 'Tomato', 'Tomatoes'])
      expect(addonKind(n), n).toBe('veggies');
    for (const n of ['American', 'Cheddar', 'Swiss', 'Mozzarella', 'Pepper Jack', 'Feta', 'Cream Cheese'])
      expect(addonKind(n), n).toBe('cheese');
    for (const n of ['Egg', 'Fresh Fruit', 'Nutella', 'Walnuts'])
      expect(addonKind(n), n).toBe('other');
  });
});

describe('sideKind (botón Sides)', () => {
  it('agrupa los sides de Buccaneer como en la carta', () => {
    expect(sideKind('French Fries')).toBe('potatoes');
    expect(sideKind('Home Fries')).toBe('potatoes');
    expect(sideKind('Onion Rings')).toBe('potatoes');
    expect(sideKind('Fried Plantains (Tostones)')).toBe('potatoes');
    expect(sideKind('Corned Beef Hash')).toBe('potatoes');
    expect(sideKind('Stuffed Baked Potato with Bacon & Cheese')).toBe('potatoes');
    expect(sideKind('Coleslaw')).toBe('salads');
    expect(sideKind('Lettuce & Tomato Salad')).toBe('salads');
    expect(sideKind('Side of Bacon')).toBe('meats');
    expect(sideKind('Side of Turkey Sausage')).toBe('meats');
    expect(sideKind('Side of 7 Grain Toast')).toBe('bread');
    expect(sideKind('Basket of Bread')).toBe('bread');
    expect(sideKind('Side of Grits')).toBe('other');
    expect(sideKind('Sliced Avocado')).toBe('other');
  });
});

describe('menuQueryFor (lo que se busca en el menú desde la ficha)', () => {
  it('traduce cómo se pide en la calle', () => {
    expect(menuQueryFor('coke').alias).toBe('soda');
    expect(menuQueryFor('refresco').alias).toBe('soda');
    expect(menuQueryFor('papas').alias).toBe('fries');
    expect(menuQueryFor('french fry').alias).toBe('french fries');
    expect(menuQueryFor('frys').alias).toBe('fries');
    expect(menuQueryFor('tocino').alias).toBe('bacon');
    expect(menuQueryFor('aguacate').alias).toBe('avocado');
    expect(menuQueryFor('side of papas').alias).toBe('fries');
  });
  it('corrige errores solo como respaldo, y no toca lo que ya es inglés', () => {
    expect(menuQueryFor('bacn').typo).toBe('bacon');
    expect(menuQueryFor('salmon').alias).toBeNull();
    expect(menuQueryFor('wings').alias).toBeNull(); // el typo "rings" solo se usa si "wings" no encuentra nada
    expect(menuQueryFor('fries')).toEqual({ alias: null, typo: null });
  });
});

describe('isNoteOnly (condimentos e indicaciones van a las notas)', () => {
  it('reconoce condimentos y cómo prepararlo', () => {
    for (const q of ['ketchup', 'mayo', 'mustard', 'hot sauce', 'pickles', 'no onions', 'well done', 'extra crispy', 'sin cebolla', 'on the side']) {
      expect(isNoteOnly(q), q).toBe(true);
    }
  });
  it('no confunde comida con indicaciones', () => {
    for (const q of ['bacon', 'extra cheese', 'fries', 'onion rings', 'coke', 'egg']) {
      expect(isNoteOnly(q), q).toBe(false);
    }
  });
});

describe('matchScore sin la forma de preparar', () => {
  it('"fried egg" encuentra el Egg del plato', () => {
    expect(matchScore('fried egg', { id: '1', name: 'Egg' })).toBeGreaterThanOrEqual(60);
    expect(matchScore('fried onion', { id: '2', name: 'Fried Onion' })).toBe(100);
  });
});

describe('isIngredient (no es "otro plato del menú")', () => {
  it('reconoce ingredientes en inglés, español y con la forma de preparar', () => {
    for (const q of ['swiss', 'egg', 'fried egg', 'tocino', 'avocado', 'mushrooms']) expect(isIngredient(q), q).toBe(true);
    for (const q of ['fries', 'cheeseburger', 'coffee']) expect(isIngredient(q), q).toBe(false);
  });
});
