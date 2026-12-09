/**
 * Escenas de cocina del seguimiento estilo ticket (abg5, aprobado por Pedro 2026-12-08).
 *
 * Datos puros, sin dibujo: qué estación de la línea cocina cada plato, en qué
 * envase va para llevar y qué se ve adentro. Se infiere del NOMBRE del plato con
 * una tabla de reglas (la primera que calza gana); si el nombre no dice nada
 * ("Lumberjack", "Chicken Marsala") se prueba con la CATEGORÍA del menú
 * ("Buttermilk Pancakes", "Sautéed Specialties"). Sin coincidencia = caja genérica.
 */

export type BagKind = 'plastic-white' | 'kraft' | 'paper-white';
export type BagPrint = 'thank-you' | 'logo' | 'name' | 'heart' | 'none';
export type ContainerKind = 'kraft' | 'foam' | 'black-plastic';

/** Empaque del restaurante (store-overrides `trackerPackaging`). */
export interface TrackerPackaging {
  bag: BagKind;
  /** 'heart' = solo un corazón rojo, sin texto. */
  print: BagPrint;
  containers: ContainerKind;
}

/** Sin override: bolsa kraft con el nombre del restaurante impreso (sirve en cualquier país). */
export const PACKAGING_DEFAULT: TrackerPackaging = { bag: 'kraft', print: 'name', containers: 'kraft' };

export type DishCategory =
  | 'soups' | 'soda' | 'shakes' | 'coffee' | 'pancakes' | 'french-toast' | 'omelettes' | 'burgers'
  | 'hot-sandwiches' | 'eggs' | 'steaks' | 'wings' | 'fries' | 'seafood' | 'pasta' | 'salads'
  | 'wraps' | 'cold-sandwiches' | 'desserts' | 'sauteed' | 'other';

export type StationId = 'griddle' | 'kettle' | 'fryer' | 'bar' | 'chargrill' | 'saute' | 'board';
export type PackId = 'clam' | 'quart' | 'shakeCup' | 'hotCup';
export type FillId = 'burgerPlate' | 'pancakeStack' | 'chickenNoodle' | 'eggsPlate' | 'omelettePlate' | 'sandwichHalves' | 'steakPlate' | 'saladMound';

/** Nombre del plato → categoría. El orden importa: "Chicken Noodle Soup" es sopa
 *  antes que pollo, "Chocolate Shake" es batido antes que postre, "Iced Tea" es
 *  bebida fría antes que té caliente, "Pancakes with eggs" son pancakes. */
export const DISH_RULES: ReadonlyArray<readonly [RegExp, DishCategory]> = [
  [/\b(soup|chowder|bisque|chili|gumbo|matzo|sopa|caldo|consom|pozole|menudo)/i, 'soups'],
  [/(milk\s?shake|shake\b|\bmalt(ed)?\b|frapp|smoothie|malteada|batido|egg cream)/i, 'shakes'],
  // "water" sin "Water Bagel"; drinks/wine/beer sirven sobre todo para la categoría ("Specialty Drinks").
  [/\b(iced (tea|coffee|latte)|soda|coke|pepsi|sprite|ginger ale|seltzer|juices?|lemonade|water(?!\s+bagels?)|snapple|gatorade|refresco|jugos?|limonada|agua|drinks?|beverages?|bebidas?|wines?|beers?|vinos?|cervezas?|cocktails?)\b/i, 'soda'],
  [/\b(coffee|espresso|latte|cappuccino|americano|mocha|macchiato|hot chocolate|cocoa|tea)\b|\bcaf[eé]|chocolate caliente/i, 'coffee'],
  [/\b(pancakes?|hot\s?cakes?|flapjacks?|waffles?|crepes?)\b/i, 'pancakes'],
  [/(french toast|pan franc[eé]s)/i, 'french-toast'],
  [/(omelet|omelette|frittata)/i, 'omelettes'],
  [/(burger|hamburgues)/i, 'burgers'],
  [/\b(melts?|panini|grilled( american| swiss| cheddar)? cheese|grilled (american|swiss|cheddar)|quesadilla|reuben|cuban|cubano|philly|cheese\s?steak|monte cristo|hot open|clubs?)\b/i, 'hot-sandwiches'],
  [/\b(eggs?|benedict|scrambled|huevos?|hash|bacon|sausage|grits|home fries)\b/i, 'eggs'],
  [/\b(steak|sirloin|rib\s?eye|t-bone|chops?|ribs|lamb|filet|churrasco|bistec|costillas|pork|chicken parm|cutlet)\b/i, 'steaks'],
  [/\b(wings?|alitas|tenders?|nuggets?|fingers)\b/i, 'wings'],
  [/\b(fries|onion rings?|tots|papas|fried|tostones|mozzarella sticks)\b/i, 'fries'],
  [/\b(fish|shrimp|salmon|tuna steak|seafood|calamari|flounder|scallops?|mariscos|camar[oó]n|pescado)\b/i, 'seafood'],
  [/\b(pasta|spaghetti|penne|ravioli|lasagna|fettuccine|linguine|ziti|mac(aroni)?\s?(and|&|n'?)\s?cheese)\b/i, 'pasta'],
  [/(saut[eé]|francaise|marsala|piccata|scampi|primavera)/i, 'sauteed'],
  [/\b(salads?|ensaladas?|caesar|bowl)\b/i, 'salads'],
  [/\b(wraps?|burritos?)\b/i, 'wraps'],
  [/\b(sandwich|sandwiches|hero|sub|hoagie|bagel|blt|torta|s[aá]ndwich)\b/i, 'cold-sandwiches'],
  [/\b(cake|pie|cheesecake|pudding|ice cream|sundae|brownie|cookie|donut|muffin|pastel|postre|helado|flan)\b/i, 'desserts'],
];

export function dishCategory(name: string, category?: string | null): DishCategory {
  for (const [re, cat] of DISH_RULES) if (re.test(name)) return cat;
  if (category) for (const [re, cat] of DISH_RULES) if (re.test(category)) return cat;
  return 'other';
}

/** Categoría → estación de la línea (null = no se dibuja en la línea). */
const CATEGORY_STATION: Record<DishCategory, StationId | null> = {
  burgers: 'griddle', 'hot-sandwiches': 'griddle', eggs: 'griddle', omelettes: 'griddle', pancakes: 'griddle', 'french-toast': 'griddle',
  fries: 'fryer', wings: 'fryer',
  shakes: 'bar', coffee: 'bar',
  soups: 'kettle',
  steaks: 'chargrill',
  pasta: 'saute', seafood: 'saute', sauteed: 'saute',
  salads: 'board', 'cold-sandwiches': 'board', wraps: 'board',
  soda: null, desserts: null, other: null,
};
/** Izquierda → derecha en la línea. */
const LINE_ORDER: StationId[] = ['griddle', 'kettle', 'chargrill', 'saute', 'fryer', 'board', 'bar'];

/** Categoría → envase para llevar (null = no se dibuja: una lata o un jugo no se "empaca"). */
const CATEGORY_PACK: Record<DishCategory, PackId | null> = {
  soups: 'quart', pasta: 'quart',
  shakes: 'shakeCup',
  coffee: 'hotCup',
  soda: null,
  burgers: 'clam', 'hot-sandwiches': 'clam', eggs: 'clam', omelettes: 'clam', pancakes: 'clam', 'french-toast': 'clam',
  steaks: 'clam', wings: 'clam', fries: 'clam', seafood: 'clam', sauteed: 'clam', salads: 'clam', wraps: 'clam', 'cold-sandwiches': 'clam',
  desserts: 'clam', other: 'clam',
};
/** Lo que se ve caer dentro del envase (sin entrada = la caja se cierra sin dibujar comida). */
const CATEGORY_FILL: Partial<Record<DishCategory, FillId>> = {
  burgers: 'burgerPlate', pancakes: 'pancakeStack', 'french-toast': 'pancakeStack', soups: 'chickenNoodle',
  eggs: 'eggsPlate', omelettes: 'omelettePlate', 'hot-sandwiches': 'sandwichHalves', 'cold-sandwiches': 'sandwichHalves',
  steaks: 'steakPlate', salads: 'saladMound',
};
export const DRINK_PACKS: ReadonlySet<PackId> = new Set<PackId>(['shakeCup', 'hotCup']);

/** Máximo dibujado: 3 estaciones, 3 envases en la bolsa, 2 bebidas al lado. */
export const MAX_STATIONS = 3;
export const MAX_BAGGED = 3;
export const MAX_DRINKS = 2;

/** `category` = nombre de la categoría del menú (la trae order-track); decide cuando el nombre no alcanza. */
export interface SceneItem { name: string; qty: number; category?: string | null }
export interface PackUnit { pack: PackId; fill: FillId | null }
export interface ScenePlan {
  /** Categorías presentes (la plancha dibuja burgers o pancakes, la barra batidora o cafetera). */
  cats: Set<DishCategory>;
  /** Estaciones de la línea, ya recortadas a MAX_STATIONS, y cuántas quedaron fuera. */
  stations: StationId[];
  moreStations: number;
  /** Envases dibujados (cada unidad de qty es uno) y cuántos quedaron fuera ("+N"). */
  bagged: PackUnit[];
  drinks: PackUnit[];
  moreUnits: number;
  /** La estación principal (para el texto "On the griddle since…"). */
  primary: StationId | null;
}

export function planScene(items: SceneItem[]): ScenePlan {
  const cats = new Set<DishCategory>();
  const bagged: PackUnit[] = [];
  const drinks: PackUnit[] = [];
  const usedStations = new Set<StationId>();
  for (const it of items) {
    const cat = dishCategory(it.name, it.category);
    cats.add(cat);
    const st = CATEGORY_STATION[cat];
    if (st) usedStations.add(st);
    const pack = CATEGORY_PACK[cat];
    if (!pack) continue;
    const qty = Math.max(1, Math.min(50, Math.floor(Number(it.qty) || 1)));
    const unit: PackUnit = { pack, fill: CATEGORY_FILL[cat] ?? null };
    for (let q = 0; q < qty; q++) (DRINK_PACKS.has(pack) ? drinks : bagged).push({ ...unit });
  }
  const all = LINE_ORDER.filter((id) => usedStations.has(id));
  // Pedido sin nada que se cocine en la línea (solo bebidas frías, postres): la plancha encendida, vacía.
  const stations = all.length ? all.slice(0, MAX_STATIONS) : ['griddle' as const];
  const moreUnits = Math.max(0, bagged.length - MAX_BAGGED) + Math.max(0, drinks.length - MAX_DRINKS);
  return {
    cats,
    stations,
    moreStations: Math.max(0, all.length - MAX_STATIONS),
    bagged: bagged.slice(0, MAX_BAGGED),
    drinks: drinks.slice(0, MAX_DRINKS),
    moreUnits,
    primary: all[0] ?? null,
  };
}

/** El número de la puerta sale de la dirección real ("37-14 104th St" → "37-14"); sin número, la placa va vacía. */
export function houseNumberOf(address: string | null | undefined): string | null {
  if (!address) return null;
  const m = address.trim().match(/^(\d{1,5}(?:-\d{1,5})?[A-Za-z]?)\b/);
  return m ? m[1].toUpperCase() : null;
}

export type KitchenSceneId = 'wait' | 'kitchen' | 'plating' | 'up' | 'home' | 'curb' | 'door' | 'handed';

/**
 * "Casi listo" del seguimiento con ticket (abg5): la escena muestra el pedido empacándose PARA LLEVAR,
 * así que el texto nunca habla de emplatar. El titular solo se usa en inglés (en español queda "Casi listo").
 */
export function boxingCopy(en: boolean, pickup: boolean, restaurant: string): { headline: string; lead: string; stamp: string } {
  return {
    headline: en ? (pickup ? 'Almost ready — head over!' : 'Almost ready') : 'Casi listo',
    lead: pickup
      ? (en ? `They're boxing it up to go. Good time to head to ${restaurant}.` : `Lo están empacando para llevar. Buen momento para salir hacia ${restaurant}.`)
      : (en ? "They're boxing it up to go." : 'Lo están empacando para llevar.'),
    stamp: en ? 'Boxing it up' : 'Empacando',
  };
}
