/**
 * Escenas de cocina del seguimiento estilo ticket (abg5, aprobado por Pedro 2026-12-08).
 *
 * Datos puros, sin dibujo: qué estación de la línea cocina cada plato, en qué
 * envase va para llevar y qué se ve adentro. Se infiere del NOMBRE del plato con
 * una tabla de reglas (la primera que calza gana); si el nombre no dice nada
 * ("Lumberjack", "Chicken Marsala") se prueba con la CATEGORÍA del menú
 * ("Buttermilk Pancakes", "Sautéed Specialties"). Sin coincidencia = un plato caliente
 * servido en el baño maría: ningún pedido deja la cocina vacía.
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

export type StationId =
  | 'griddle' | 'waffle' | 'kettle' | 'chargrill' | 'carving' | 'saute' | 'fryer' | 'steam' | 'board' | 'pastry' | 'bar' | 'drinks';
export type PackId = 'clam' | 'quart' | 'cup' | 'shakeCup' | 'hotCup' | 'coldCup' | 'bottle' | 'sundaeCup';
/** Lo que se ve dentro del envase. Caja (clam): un plato dibujado. Quart / vasito (cup): el contenido.
 *  Vasos y botellas: el tipo de bebida (el color sale de `tint`). */
export type FillId =
  // caja
  | 'burgerPlate' | 'pancakeStack' | 'wafflePlate' | 'frenchToastPlate' | 'eggsPlate' | 'omelettePlate' | 'baconSausage'
  | 'hashPlate' | 'homeFries' | 'quesadilla' | 'sandwichHalves' | 'wrapHalves' | 'bagelPlate' | 'avocadoToast'
  | 'steakPlate' | 'ribsPlate' | 'surfTurf' | 'fishPlate' | 'chickenPlate' | 'dinnerPlate' | 'gyroPlate' | 'meatSlices'
  | 'sauteedPlate' | 'parmPlate' | 'clamsPlate' | 'crabCakes' | 'friesPile' | 'ringsPile' | 'sticksPile' | 'wingsPile'
  | 'tendersPile' | 'friedChicken' | 'friedFishPlate' | 'appBites' | 'nachos' | 'tacos' | 'bakedPotato' | 'spinachPie'
  | 'mixedPlate' | 'saladMound' | 'grapefruitHalf' | 'cakeSlice' | 'pieSlice' | 'wholeCake' | 'pastries' | 'cookies'
  | 'brownies' | 'muffins' | 'toastSide'
  // quart
  | 'qSoup' | 'qChili' | 'qPasta' | 'qMac' | 'qOatmeal' | 'qGrits' | 'qYogurt' | 'qFruit' | 'qCereal'
  // vasito de acompañamiento
  | 'cMash' | 'cRice' | 'cVeg' | 'cStuffing' | 'cColeslaw' | 'cPotatoSalad' | 'cCottage' | 'cFeta' | 'cGuac' | 'cTzatziki'
  | 'cJalapenos' | 'cAvocado' | 'cLox' | 'cApplesauce' | 'cGrapeLeaves' | 'cPudding' | 'cRicePudding' | 'cMousse' | 'cJello'
  | 'cFlan' | 'cTartufo'
  // vasos y botellas
  | 'shake' | 'coffee' | 'soda' | 'cocktail' | 'beer' | 'wine' | 'sundae' | 'bananaSplit' | 'scoops';

interface CatSpec { st: StationId; pack: PackId; fill: FillId }
/** Categoría → estación de la línea, envase para llevar y lo que se ve adentro. TODAS tienen las tres:
 *  ningún plato deja la cocina vacía ni la caja sin comida. */
const CATS = {
  // plancha
  burgers: { st: 'griddle', pack: 'clam', fill: 'burgerPlate' },
  'hot-sandwiches': { st: 'griddle', pack: 'clam', fill: 'sandwichHalves' },
  eggs: { st: 'griddle', pack: 'clam', fill: 'eggsPlate' },
  omelettes: { st: 'griddle', pack: 'clam', fill: 'omelettePlate' },
  pancakes: { st: 'griddle', pack: 'clam', fill: 'pancakeStack' },
  'french-toast': { st: 'griddle', pack: 'clam', fill: 'frenchToastPlate' },
  'breakfast-meats': { st: 'griddle', pack: 'clam', fill: 'baconSausage' },
  hash: { st: 'griddle', pack: 'clam', fill: 'hashPlate' },
  'home-fries': { st: 'griddle', pack: 'clam', fill: 'homeFries' },
  quesadillas: { st: 'griddle', pack: 'clam', fill: 'quesadilla' },
  // wafflera
  waffles: { st: 'waffle', pack: 'clam', fill: 'wafflePlate' },
  // olla
  soups: { st: 'kettle', pack: 'quart', fill: 'qSoup' },
  chili: { st: 'kettle', pack: 'quart', fill: 'qChili' },
  oatmeal: { st: 'kettle', pack: 'quart', fill: 'qOatmeal' },
  grits: { st: 'kettle', pack: 'quart', fill: 'qGrits' },
  // parrilla
  steaks: { st: 'chargrill', pack: 'clam', fill: 'steakPlate' },
  ribs: { st: 'chargrill', pack: 'clam', fill: 'ribsPlate' },
  'surf-turf': { st: 'chargrill', pack: 'clam', fill: 'surfTurf' },
  seafood: { st: 'chargrill', pack: 'clam', fill: 'fishPlate' },
  'grilled-chicken': { st: 'chargrill', pack: 'clam', fill: 'chickenPlate' },
  // carnes al corte
  roast: { st: 'carving', pack: 'clam', fill: 'dinnerPlate' },
  greek: { st: 'carving', pack: 'clam', fill: 'gyroPlate' },
  'deli-meats': { st: 'carving', pack: 'clam', fill: 'meatSlices' },
  // salteado
  sauteed: { st: 'saute', pack: 'clam', fill: 'sauteedPlate' },
  pasta: { st: 'saute', pack: 'quart', fill: 'qPasta' },
  mac: { st: 'saute', pack: 'quart', fill: 'qMac' },
  parm: { st: 'saute', pack: 'clam', fill: 'parmPlate' },
  clams: { st: 'saute', pack: 'clam', fill: 'clamsPlate' },
  'crab-cakes': { st: 'saute', pack: 'clam', fill: 'crabCakes' },
  // freidora
  fries: { st: 'fryer', pack: 'clam', fill: 'friesPile' },
  'onion-rings': { st: 'fryer', pack: 'clam', fill: 'ringsPile' },
  'mozz-sticks': { st: 'fryer', pack: 'clam', fill: 'sticksPile' },
  wings: { st: 'fryer', pack: 'clam', fill: 'wingsPile' },
  tenders: { st: 'fryer', pack: 'clam', fill: 'tendersPile' },
  'fried-chicken': { st: 'fryer', pack: 'clam', fill: 'friedChicken' },
  'fried-seafood': { st: 'fryer', pack: 'clam', fill: 'friedFishPlate' },
  apps: { st: 'fryer', pack: 'clam', fill: 'appBites' },
  nachos: { st: 'fryer', pack: 'clam', fill: 'nachos' },
  tacos: { st: 'fryer', pack: 'clam', fill: 'tacos' },
  // baño maría (y lo que no se reconoce: un plato caliente servido, nunca la plancha vacía)
  mash: { st: 'steam', pack: 'cup', fill: 'cMash' },
  rice: { st: 'steam', pack: 'cup', fill: 'cRice' },
  veg: { st: 'steam', pack: 'cup', fill: 'cVeg' },
  stuffing: { st: 'steam', pack: 'cup', fill: 'cStuffing' },
  'baked-potato': { st: 'steam', pack: 'clam', fill: 'bakedPotato' },
  'spinach-pie': { st: 'steam', pack: 'clam', fill: 'spinachPie' },
  other: { st: 'steam', pack: 'clam', fill: 'mixedPlate' },
  // fríos
  salads: { st: 'board', pack: 'clam', fill: 'saladMound' },
  'cold-sandwiches': { st: 'board', pack: 'clam', fill: 'sandwichHalves' },
  wraps: { st: 'board', pack: 'clam', fill: 'wrapHalves' },
  bagels: { st: 'board', pack: 'clam', fill: 'bagelPlate' },
  'avocado-toast': { st: 'board', pack: 'clam', fill: 'avocadoToast' },
  fruit: { st: 'board', pack: 'quart', fill: 'qFruit' },
  yogurt: { st: 'board', pack: 'quart', fill: 'qYogurt' },
  cereal: { st: 'board', pack: 'quart', fill: 'qCereal' },
  grapefruit: { st: 'board', pack: 'clam', fill: 'grapefruitHalf' },
  coleslaw: { st: 'board', pack: 'cup', fill: 'cColeslaw' },
  'potato-salad': { st: 'board', pack: 'cup', fill: 'cPotatoSalad' },
  cottage: { st: 'board', pack: 'cup', fill: 'cCottage' },
  feta: { st: 'board', pack: 'cup', fill: 'cFeta' },
  guac: { st: 'board', pack: 'cup', fill: 'cGuac' },
  tzatziki: { st: 'board', pack: 'cup', fill: 'cTzatziki' },
  jalapenos: { st: 'board', pack: 'cup', fill: 'cJalapenos' },
  avocado: { st: 'board', pack: 'cup', fill: 'cAvocado' },
  lox: { st: 'board', pack: 'cup', fill: 'cLox' },
  applesauce: { st: 'board', pack: 'cup', fill: 'cApplesauce' },
  'grape-leaves': { st: 'board', pack: 'cup', fill: 'cGrapeLeaves' },
  // postres y panadería
  cakes: { st: 'pastry', pack: 'clam', fill: 'cakeSlice' },
  pies: { st: 'pastry', pack: 'clam', fill: 'pieSlice' },
  'whole-cake': { st: 'pastry', pack: 'clam', fill: 'wholeCake' },
  pastries: { st: 'pastry', pack: 'clam', fill: 'pastries' },
  cookies: { st: 'pastry', pack: 'clam', fill: 'cookies' },
  brownies: { st: 'pastry', pack: 'clam', fill: 'brownies' },
  muffins: { st: 'pastry', pack: 'clam', fill: 'muffins' },
  bread: { st: 'pastry', pack: 'clam', fill: 'toastSide' },
  pudding: { st: 'pastry', pack: 'cup', fill: 'cPudding' },
  'rice-pudding': { st: 'pastry', pack: 'cup', fill: 'cRicePudding' },
  mousse: { st: 'pastry', pack: 'cup', fill: 'cMousse' },
  jello: { st: 'pastry', pack: 'cup', fill: 'cJello' },
  flan: { st: 'pastry', pack: 'cup', fill: 'cFlan' },
  tartufo: { st: 'pastry', pack: 'cup', fill: 'cTartufo' },
  sundae: { st: 'pastry', pack: 'sundaeCup', fill: 'sundae' },
  'banana-split': { st: 'pastry', pack: 'sundaeCup', fill: 'bananaSplit' },
  'ice-cream': { st: 'pastry', pack: 'sundaeCup', fill: 'scoops' },
  // barra (batidos y café) y bebidas
  shakes: { st: 'bar', pack: 'shakeCup', fill: 'shake' },
  coffee: { st: 'bar', pack: 'hotCup', fill: 'coffee' },
  soda: { st: 'drinks', pack: 'coldCup', fill: 'soda' },
  cocktails: { st: 'drinks', pack: 'coldCup', fill: 'cocktail' },
  beer: { st: 'drinks', pack: 'bottle', fill: 'beer' },
  wine: { st: 'drinks', pack: 'bottle', fill: 'wine' },
} as const satisfies Record<string, CatSpec>;

export type DishCategory = keyof typeof CATS;
export const DISH_CATEGORIES = Object.keys(CATS) as DishCategory[];
export const categorySpec = (c: DishCategory): CatSpec => CATS[c];

/** Nombre del plato → categoría. La primera regla que calza gana, así que el orden importa:
 *  lo compuesto antes que lo simple ("Chili Cheeseburger" es burger, no chili; "Waffle Fries" son papas,
 *  no waffles; "Chicken Salad Sandwich" es sándwich, no ensalada; "Ice Cream Soda" es batido, no soda). */
export const DISH_RULES: ReadonlyArray<readonly [RegExp, DishCategory]> = [
  // ── bebidas ──
  [/(milk\s?shake|\bshakes?\b|\bmalt(ed)?\b|frapp|smoothie|malteada|batido|egg cream|ice cream soda|float\b)/i, 'shakes'],
  [/(daiquiri|colada|chi-chi|\brussian\b|margarita|martini|mojito|mimosa|sangria|collins|\b(whiskey|apricot|amaretto|midori|pisco|vodka|gin|rum) sour\b|\bsling\b|\bfizz\b|\bpunch\b|kamikaze|zombie|godfather|cadillac|brandy alexander|slammer|\bbreeze\b|fuzzy navel|melon ball|woo woo|casa blanca|toasted almond|sex on the beach|long island|l\.\s?i\. iced tea|blue hawaiian|bloody mary|cocktails?|c[oó]cteles?|tragos?)/i, 'cocktails'],
  [/\b(beers?|cervezas?|lager|(?<!ginger )ale|ipa|stout|budweiser|bud light|coors|corona|modelo|presidente|stella|heineken|beck'?s|miller|michelob|guinness|pilsner)\b/i, 'beer'],
  [/\b(wines?|vinos?|cabernet|chardonnay|merlot|pinot|sauvignon|chianti|riesling|prosecco|champagne|malbec|zinfandel|moscato)\b/i, 'wine'],
  [/(\biced (tea|coffee|latte)\b|\bsodas?\b|\bcoke\b|\bcola\b|pepsi|sprite|ginger ale|seltzer|\bjuices?\b|lemonade|\bwater\b(?!\s+bagels?)|snapple|gatorade|refrescos?|\bjugos?\b|limonada|\bagua\b|shirley temple|\bv8\b|^(chocolate |cold |whole |skim )?milk\b|\bdrinks?\b|beverages?|bebidas?)/i, 'soda'],
  [/(\bcoffee\b(?!\s+cake)|espresso|\blatte\b|cappuccino|americano|mocha|macchiato|hot chocolate|\bcocoa\b|\bteas?\b|\bcaf[eé](?![a-z])|chocolate caliente|(^|\s)té(\s|$))/i, 'coffee'],
  // ── lo que gana a sus ingredientes ──
  [/benedict/i, 'eggs'],
  [/crab ?cakes?|fish ?cakes?/i, 'crab-cakes'],
  [/(pot|shepherd'?s|cottage) pie/i, 'roast'],
  [/baked potato|papa al horno/i, 'baked-potato'],
  [/\bclubs?\b/i, 'hot-sandwiches'],
  // ── desayuno de plancha (antes que los postres: "Belgian Waffle Sundae" es waffle) ──
  [/waffles?(?!\s+fries)/i, 'waffles'],
  [/(pancakes?|hot\s?cakes?|flapjacks?|crepes?|short stack|lumberjack|panqueques?)/i, 'pancakes'],
  [/(french toast|pan franc[eé]s|torrejas?)/i, 'french-toast'],
  // ── postres (antes que la fruta y la panadería) ──
  [/(\bwhole\b.*\b(cake|cheesecake|pie)\b|\btorta entera\b)/i, 'whole-cake'],
  [/(brownie all the way|\bsundaes?\b)/i, 'sundae'],
  [/banana split/i, 'banana-split'],
  [/(ice cream|gelato|\bhelados?\b|\bscoops?\b)/i, 'ice-cream'],
  [/rice pudding|arroz con leche/i, 'rice-pudding'],
  [/\bpuddings?\b|\bpud[ií]n\b/i, 'pudding'],
  [/\bmousse\b/i, 'mousse'],
  [/\bjell?-?o\b|gelatina/i, 'jello'],
  [/\bflan\b/i, 'flan'],
  [/\btartufo\b/i, 'tartufo'],
  [/spinach pie|spanakopita/i, 'spinach-pie'],
  [/(danish|strudel|turnover|croissant|\bhorns?\b|napoleon|cannoli|baklava|greek pastr|\bpastr(y|ies)\b|eclair|cinnamon roll|pan dulce|empanadas? dulces?)/i, 'pastries'],
  [/(cookies?|biscotti|rugelach|macaroons?|hamantasch|linzer|galletas?)/i, 'cookies'],
  [/\bbrownies?\b/i, 'brownies'],
  [/(english muffin)/i, 'bread'],
  [/\bmuffins?\b|magdalenas?/i, 'muffins'],
  [/(\bpies?\b|\btarts?\b|\bcobbler\b|\bcrumb\b|\bpay de\b)/i, 'pies'],
  [/(cheesecake|\bcakes?\b|tiramisu|tres leches|shortcake|\bpastel\b|\bpostres?\b|\bdesserts?\b|\bdulces?\b)/i, 'cakes'],
  // ── desayuno ──
  [/(omelet|omelette|frittata|tortilla de huevo)/i, 'omelettes'],
  [/^(side of )?(turkey |canadian )?(bacon|sausage)$/i, 'breakfast-meats'],
  [/^(side of )?corned beef hash$/i, 'hash'],
  [/^(side of )?home fries$/i, 'home-fries'],
  [/^(side of )?grits$/i, 'grits'],
  [/(oatmeal|\boats\b|porridge|\bavena\b)/i, 'oatmeal'],
  [/(yogurt|yoghurt|parfait|\byogur\b)/i, 'yogurt'],
  [/(cereals?|granola|corn flakes|\bcereal\b)/i, 'cereal'],
  [/grapefruit(?!\s+juice)/i, 'grapefruit'],
  [/avocado toast|tostada de aguacate/i, 'avocado-toast'],
  [/\bbagels?\b/i, 'bagels'],
  // ── platos compuestos que ganan a sus ingredientes ──
  [/(burger|hamburgues)/i, 'burgers'],
  [/quesadillas?/i, 'quesadillas'],
  [/\bnachos?\b/i, 'nachos'],
  [/\btacos?\b(?!\s+salad)/i, 'tacos'],
  [/\b(wraps?|burritos?|rolls platter)\b/i, 'wraps'],
  [/(\bgyros?\b|souvlaki|shawarma)/i, 'greek'],
  [/(egg salad|chicken salad|tuna( fish)? salad|shrimp salad)\s+(sandwich|club)/i, 'cold-sandwiches'],
  [/(potato salad|ensalada de papa)/i, 'potato-salad'],
  [/(cole\s?slaw|\bslaw\b)/i, 'coleslaw'],
  [/apple ?sauce|pur[eé] de manzana/i, 'applesauce'],
  [/(fruit salad|fresh fruit|\bberries\b|\bmelon\b|fruit cup|\bfruits?\b|\bfrutas?\b)/i, 'fruit'],
  [/(\bsalads?\b|ensaladas?|\bcaesar\b|\bgreens\b|stuffed .*avocado)/i, 'salads'],
  [/\bchili\b(?!\s+(cheese|con carne cheese))|bowl of chili/i, 'chili'],
  [/(\bsoups?\b|chowder|bisque|gumbo|matzo|\bsopas?\b|\bcaldo\b|consom|pozole|menudo|greek lemon|avgolemono)/i, 'soups'],
  [/(\bmelts?\b|panini|grilled( american| swiss| cheddar)? cheese|grilled (american|swiss|cheddar)|reuben|\bcuban\b|cubano|philly|cheese\s?steak|monte cristo|pulled pork|\bblt\b)/i, 'hot-sandwiches'],
  [/\b(grilled|fried|eggs?|bacon|sausage|parm\w*|cordon bleu|cutlet|chicken|steak|melt)\b.*\bsandwich/i, 'hot-sandwiches'],
  [/\b(sandwich|sandwiches|hero|sub|hoagie|torta|s[aá]ndwich)\b/i, 'cold-sandwiches'],
  [/(\beggs?\b|benedict|scrambled|huevos?|\bhash\b|\bbacon\b|\bsausage\b)/i, 'eggs'],
  // ── carnes, aves y mariscos ──
  [/(surf|\bturf\b|sea & land|sea and land|beef & reef|steak & shrimp|steak and shrimp|lobster|langosta)/i, 'surf-turf'],
  [/\bribs\b|costillas/i, 'ribs'],
  [/\bparm(igiana|esan)?\b|parmesana/i, 'parm'],
  [/(saut[eé]|francaise|marsala|piccata|scampi|primavera|cordon bleu)/i, 'sauteed'],
  [/(mac(aroni)?\s?(and|&|n'?)\s?cheese|mac n' cheese)/i, 'mac'],
  [/(pasta|spaghetti|penne|ravioli|lasagna|fettuccine|linguine|ziti|rigatoni|gnocchi|tortellini|frutti di mare|da vinci|fideos?)/i, 'pasta'],
  [/(steak|sirloin|rib\s?eye|t-bone|porterhouse|tenderloin|\bchops?\b|\blamb\b|churrasco|bistec|carne asada)/i, 'steaks'],
  [/\b(wings?|alitas)\b/i, 'wings'],
  [/\b(tenders?|nuggets?|fingers)\b/i, 'tenders'],
  [/fried chicken|pollo frito/i, 'fried-chicken'],
  [/(crab ?cakes?)/i, 'crab-cakes'],
  [/\bclams?\b|almejas/i, 'clams'],
  [/(fried\b.*\b(shrimp|calamari|filet|sole|tilapia|scallops|fish|clams|seafood)|fish (&|and|n'?) chips|calamari|fisherman|mariner|chicharr[oó]n de pescado)/i, 'fried-seafood'],
  [/\b(fish|shrimp|salmon|tuna steak|seafood|scallops?|sole|tilapia|flounder|cod|mariscos|camar[oó]n(es)?|pescado|salm[oó]n)\b/i, 'seafood'],
  [/(grilled (breast of )?chicken|chicken breast|chicken (dinner|platter)|pollo a la (plancha|parrilla)|\bpechuga\b)/i, 'grilled-chicken'],
  [/^(side of )?(ham|turkey|pastrami|corned beef|salami|roast beef)$/i, 'deli-meats'],
  [/(roast|carved|carving|hot open|brisket|corned beef|pastrami|meat ?loaf|pot roast|virginia ham|\bentr[eé]es?\b|\bdinners?\b)/i, 'roast'],
  // ── fritos ──
  [/(onion rings?|aros de cebolla)/i, 'onion-rings'],
  [/mozzarella sticks|dedos de queso/i, 'mozz-sticks'],
  [/(\bfries\b|\btots\b|papas fritas|tostones|plantains?|\bpatacones\b)/i, 'fries'],
  [/(poppers|potato skins|stuffed mushrooms|sampler|\bappetizers?\b|\bstarters?\b|\bentradas?\b|\bbites\b|croquetas?)/i, 'apps'],
  // ── acompañamientos ──
  [/(mashed|pur[eé])/i, 'mash'],
  [/(\brice\b|\barroz\b)/i, 'rice'],
  [/(vegetables?|veggies|broccoli|\bverduras?\b|\bvegetales\b|green beans|\bcorn\b|spinach)/i, 'veg'],
  [/\bstuffing\b|relleno/i, 'stuffing'],
  [/\bfeta\b/i, 'feta'],
  [/(cottage cheese|reques[oó]n)/i, 'cottage'],
  [/(guacamole|\bguac\b)/i, 'guac'],
  [/tzatziki/i, 'tzatziki'],
  [/jalape[ñn]os?/i, 'jalapenos'],
  [/(sliced avocado|\baguacate\b|\bavocado\b)/i, 'avocado'],
  [/(\blox\b|smoked salmon)/i, 'lox'],
  [/grape leaves|dolmas?/i, 'grape-leaves'],
  [/(\btoast\b|\bbread\b|\brolls?\b|\bpita\b|\bpan\b|\bbiscuits?\b|\bbake shop\b|panader[ií]a|tostadas?)/i, 'bread'],
  [/(\bsides?\b|\bacompa[ñn]antes?\b|guarniciones?)/i, 'veg'],
];

export function dishCategory(name: string, category?: string | null): DishCategory {
  for (const [re, cat] of DISH_RULES) if (re.test(name)) return cat;
  if (category) for (const [re, cat] of DISH_RULES) if (re.test(category)) return cat;
  return 'other';
}

/** Color de la bebida (vaso frío, botella, batido): sale del nombre; sin pista = el de la categoría. */
const TINTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/blue (moon|hawaiian)/i, '#3b6fd6'],
  [/chocolate|oreo|nutella|mocha/i, '#6b3820'],
  [/black russian|godfather|\bcola\b|\bcoke\b|pepsi|root beer|\bsodas?\b/i, '#4a2412'],
  [/egg cream/i, '#7a4a2a'],
  [/white russian|brandy alexander|toasted almond|colada|chi-chi|casa blanca|vanilla/i, '#efe2c6'],
  [/golden cadillac|banana/i, '#f2dc8a'],
  [/pineapple|hawaiian/i, '#f6d24a'],
  [/orange|mimosa|fuzzy navel|sex on the beach|planter|zombie|floridian/i, '#f39c1e'],
  [/grapefruit/i, '#f4a3a0'],
  [/tomato|v8|bloody/i, '#c0301f'],
  [/apple/i, '#e8b44a'],
  [/strawberry|daiquiri|alabama slammer|sweet summer/i, '#e4404a'],
  [/shirley temple|woo woo|sea breeze|bay breeze|cranberry|singapore|sloe gin|fruit fusion|punch/i, '#d9304a'],
  [/lemonade|lemon|collins|kamikaze|sour/i, '#f4e48a'],
  [/melon/i, '#9ad04a'],
  [/iced tea|l\.\s?i\.|long island/i, '#9a5a1e'],
  [/iced coffee|frapp/i, '#b07a4e'],
  [/^(whole |cold |skim )?milk/i, '#fbf8f0'],
  [/seltzer|sprite|water|ginger ale|7.?up/i, '#e4efe8'],
  [/cabernet|merlot|chianti|malbec|zinfandel|pinot noir|red wine|tinto/i, '#7a1a2a'],
  [/chardonnay|pinot grigio|sauvignon blanc|riesling|white wine|blanco|prosecco|moscato/i, '#f0e29a'],
];
const TINT_DEFAULT: Partial<Record<DishCategory, string>> = { soda: '#4a2412', cocktails: '#f39c1e', beer: '#e8a23a', wine: '#7a1a2a', shakes: '#6b3820' };
export function drinkTint(name: string, cat: DishCategory): string | undefined {
  if (!(cat in TINT_DEFAULT)) return undefined;
  if (cat === 'beer') return TINT_DEFAULT.beer;
  for (const [re, c] of TINTS) if (re.test(name)) return c;
  return TINT_DEFAULT[cat];
}

/** Izquierda → derecha en la línea. */
const LINE_ORDER: StationId[] = ['griddle', 'waffle', 'kettle', 'chargrill', 'carving', 'saute', 'fryer', 'steam', 'board', 'pastry', 'bar', 'drinks'];
export const DRINK_PACKS: ReadonlySet<PackId> = new Set<PackId>(['shakeCup', 'hotCup', 'coldCup', 'bottle', 'sundaeCup']);

/** Máximo dibujado: 3 estaciones, 3 envases en la bolsa, 2 bebidas al lado. */
export const MAX_STATIONS = 3;
export const MAX_BAGGED = 3;
export const MAX_DRINKS = 2;

/** `category` = nombre de la categoría del menú (la trae order-track); decide cuando el nombre no alcanza. */
export interface SceneItem { name: string; qty: number; category?: string | null }
/** `cold`: sale de fríos o de postres → en la bolsa no echa vapor. */
export interface PackUnit { pack: PackId; fill: FillId; tint?: string; cold?: true }
export interface ScenePlan {
  /** Categorías presentes (cada estación dibuja lo que se está haciendo según estas). */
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
  /** Solo bebidas (el helado en copa no cuenta): no hay bolsa, van en un portavasos de cartón. */
  drinksOnly: boolean;
}

export function planScene(items: SceneItem[]): ScenePlan {
  const cats = new Set<DishCategory>();
  const bagged: PackUnit[] = [];
  const drinks: PackUnit[] = [];
  const usedStations = new Set<StationId>();
  for (const it of items) {
    const cat = dishCategory(it.name, it.category);
    cats.add(cat);
    const { st, pack, fill } = CATS[cat];
    usedStations.add(st);
    const qty = Math.max(1, Math.min(50, Math.floor(Number(it.qty) || 1)));
    const tint = drinkTint(it.name, cat);
    const unit: PackUnit = tint ? { pack, fill, tint } : { pack, fill };
    if (st === 'board' || st === 'pastry') unit.cold = true;
    for (let q = 0; q < qty; q++) (DRINK_PACKS.has(pack) ? drinks : bagged).push({ ...unit });
  }
  const all = LINE_ORDER.filter((id) => usedStations.has(id));
  // Pedido vacío (no debería pasar): la plancha encendida.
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
    drinksOnly: bagged.length === 0 && drinks.length > 0 && drinks.every((u) => u.pack !== 'sundaeCup'),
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
export function boxingCopy(en: boolean, pickup: boolean, restaurant: string, drinksOnly = false): { headline: string; lead: string; stamp: string } {
  const headline = en ? (pickup ? 'Almost ready — head over!' : 'Almost ready') : 'Casi listo';
  if (drinksOnly) {
    return {
      headline,
      lead: pickup
        ? (en ? `Your drinks are getting their lids. Good time to head to ${restaurant}.` : `Les están poniendo la tapa a tus bebidas. Buen momento para salir hacia ${restaurant}.`)
        : (en ? 'Your drinks are getting their lids.' : 'Les están poniendo la tapa a tus bebidas.'),
      stamp: en ? 'Lids on' : 'Tapando',
    };
  }
  return {
    headline,
    lead: pickup
      ? (en ? `They're boxing it up to go. Good time to head to ${restaurant}.` : `Lo están empacando para llevar. Buen momento para salir hacia ${restaurant}.`)
      : (en ? "They're boxing it up to go." : 'Lo están empacando para llevar.'),
    stamp: en ? 'Boxing it up' : 'Empacando',
  };
}
