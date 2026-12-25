import type { NoteChipRule } from './note-chips';
import type { TrackerPackaging } from './kitchen-scene';

/**
 * Per-store UI overrides.
 *
 * Add a slug entry here to activate specific optimizations or behaviour
 * for one store without affecting any other. Changes take effect after deploy.
 *
 * To add a new override for a store:
 *   1. Add its slug key below.
 *   2. Set the relevant flags.
 *   3. Deploy — no DB migration required.
 */

export interface StoreOverrides {
  /**
   * Enable Next.js image optimization for Supabase storage images.
   * Requires *.supabase.co in next.config.js remotePatterns (already configured).
   * Recommended for stores with large catalogs (50+ products with images).
   */
  optimizeImages?: boolean;

  /**
   * Show a "Volver arriba" button in the mobile pills bar.
   * Useful for very long menus.
   */
  showScrollTop?: boolean;

  /**
   * Enable natural-language menu search ("algo sin gluten y picante").
   * Falls back to the lexical engine when the query is a plain dish name, so
   * turning this off only removes the intent layer — normal search keeps working.
   * Rollout: enabled per store first, then globally once validated in the field.
   */
  naturalSearch?: boolean;

  /**
   * Defines the layout mode for the store's public menu page.
   * - "default": The standard grid layout for multiple products (Uber Eats style).
   * - "high_conversion": Optimized for single, high-ticket, emotional buying products.
   *                      Removes grids, focuses on large visuals and direct CTAs.
   */
  layout_mode?: "default" | "high_conversion";

  /**
   * For 'high_conversion' mode: Specifies the ID of the product to feature prominently
   * in the hero and featured product sections.
   */
  heroProductId?: string;

  /**
   * For 'high_conversion' mode: Specifies a list of product IDs to be displayed
   * as selectable pack options.
   */
  packProductIds?: string[];

  /**
   * Keep the store out of search engines: noindex,nofollow on the menu page
   * and excluded from sitemap.xml. For stores used as private demos/tests
   * that carry a real business's name (we don't want them showing up when
   * someone searches for that business).
   */
  noindex?: boolean;

  /**
   * Tienda de demostración (revisores de Google/Apple): un pedido que nadie
   * acepta se cancela igual, pero NO pausa la tienda 24 h, para que el
   * siguiente revisor también pueda pedir.
   */
  demoStore?: boolean;

  /**
   * Cabecera de los emails al cliente (pedido y marketing): imagen 2x/3x de
   * 440 px de ancho con el letrero del restaurante YA sobre su fondo. Si no
   * hay, el email usa el logo redondo + nombre.
   */
  emailHeaderImageUrl?: string;

  /** Botoncitos bajo "Special instructions": un toque escribe el pedido en la
   *  nota. Para lo ocasional; lo que se pide seguido va como opción. */
  noteChips?: NoteChipRule[];

  /** Piloto: en estos platos los extras del buscador se ven como botones
   *  agrupados (carnes, vegetales, quesos) sin escribir, y las opciones cortas
   *  van en grilla de 2 columnas del mismo ancho en vez de píldoras sueltas. */
  extrasVisibleProductIds?: string[];
  /** Lo mismo que extrasVisibleProductIds, para categorías enteras. */
  extrasVisibleCategoryIds?: string[];

  /** Las opciones cortas (chips) de TODOS los platos van en grilla de 2
   *  columnas del mismo ancho, con el precio debajo, en vez de píldoras sueltas. */
  chipsGrid?: boolean;
  /** Seguimiento del pedido como ticket de diner (nombre, sellos, mapa oscuro). */
  trackerTicket?: boolean;
  /** Empaque que se dibuja en las escenas de cocina del seguimiento ticket
   *  (bolsa, lo impreso en la bolsa, envases). Sin esto: bolsa kraft con el
   *  nombre del restaurante y cajas kraft. 'heart' = solo corazón rojo, sin texto. */
  trackerPackaging?: TrackerPackaging;

  /** Botón "Sides" en la ficha: los platos de las categorías de sides del menú,
   *  en cuadritos con foto. Sale solo en los platos de `rules`; `first` son los
   *  nombres de los sides que mejor van con ese tipo de plato (el resto, en
   *  "See all sides"). Se agregan aparte, al tocar el botón verde. */
  sidesTab?: {
    sidesCategoryIds: string[];
    rules: { categoryIds: string[]; first: string[] }[];
  };

  /** Piloto de la ficha "como el POS": arriba lo básico (cada respuesta se
   *  pliega en una línea con "Change") y lo opcional con precio en "Add-ons",
   *  filas con precio que se abren ahí mismo. Solo cambia el dibujo; precio,
   *  validación y ticket son los mismos. Ver lib/pos-sheet.ts. */
  posSheetProductIds?: string[];
  /** La ficha POS en todos los platos de la tienda (Pedro, 2026-12-06). */
  posSheetAll?: boolean;

  /** Color detrás de las fotos de los platos mientras cargan (tarjetas, filas,
   *  ficha, carrito): el del fondo de las fotos de la tienda. Con fotos oscuras
   *  y la espera en gris clarito, cada foto que llegaba parpadeaba de blanco a
   *  oscuro (Pedro 2026-12-15, iPhone). Sin esto: el gris clarito de siempre. */
  photoBackdrop?: string;
  /** Lo mismo para la portada: su color promedio. */
  coverBackdrop?: string;
}

const BURGERS = ['c1000001-0000-0000-0000-000000000014', 'c1000001-0000-0000-0000-000000000015'];
const SANDWICHES = [
  'c1000001-0000-0000-0000-000000000016', // Carving Board
  'c1000001-0000-0000-0000-000000000017', // Classic Fish
  'c1000001-0000-0000-0000-000000000018', // Classic Egg
  'c1000001-0000-0000-0000-000000000019', // Triple Decker Clubs
  'c1000001-0000-0000-0000-000000000022', // Chicken Breast
  'c1000001-0000-0000-0000-000000000023', // Classic Meat
  'c1000001-0000-0000-0000-000000000024', // Classic Cheese
  'c1000001-0000-0000-0000-000000000025', // Signature
];
const EGG_SANDWICHES = 'c1000001-0000-0000-0000-000000000018';
/** Sándwiches cuya descripción dice "with coleslaw" (Signature: todos menos Monte Cristo). */
const SANDWICHES_WITH_COLESLAW = [
  'c1000001-0000-0000-0000-000000000016', // Carving Board
  'c1000001-0000-0000-0000-000000000019', // Triple Decker Clubs
  'c1000001-0000-0000-0000-000000000022', // Chicken Breast
  'c1000001-0000-0000-0000-000000000025', // Signature
];
const EGGS = [
  'c1000001-0000-0000-0000-000000000003', // Farm Fresh Eggs
  'c1000001-0000-0000-0000-000000000004', // Egg Omelettes
  'c1000001-0000-0000-0000-000000000005', // 3 Egg Specialty Omelettes
];
const FARM_FRESH_EGGS = 'c1000001-0000-0000-0000-000000000003';
const OMELETTES = [
  'c1000001-0000-0000-0000-000000000004', // Egg Omelettes
  'c1000001-0000-0000-0000-000000000005', // 3 Egg Specialty Omelettes
];
/** Sándwiches cuya descripción dice "pickle" (el Cuban va por id). */
const SANDWICHES_WITH_PICKLE = [
  'c1000001-0000-0000-0000-000000000016', // Carving Board
  'c1000001-0000-0000-0000-000000000019', // Triple Decker Clubs
  'c1000001-0000-0000-0000-000000000022', // Chicken Breast
];
const SALADS = ['c1000001-0000-0000-0000-000000000021'];
const SAUTEED = ['c1000001-0000-0000-0000-000000000035']; // todas llevan salsa
const PASTAS = ['c1000001-0000-0000-0000-000000000032'];
const BREAKFAST = [
  ...EGGS,
  'c1000001-0000-0000-0000-000000000009', // The Benedict
  'c1000001-0000-0000-0000-000000000010', // Buttermilk Pancakes
  'c1000001-0000-0000-0000-000000000011', // French Toast
  'c1000001-0000-0000-0000-000000000012', // Belgian Waffles
  'c1000001-0000-0000-0000-000000000037', // Steak and Eggs
];
const WRAPS = [
  'c1000001-0000-0000-0000-000000000026', // Panini and Wrap Corner
  '07945cb8-ad4d-4430-8f7e-c66748f57282', // Wraps & Burritos
];
const DINNER = [
  'b02035b1-ed97-47e3-bd49-6c23f4918582', // Steaks & Ribs
  'c1000001-0000-0000-0000-000000000029', // Entrees
  'c1000001-0000-0000-0000-000000000030', // Greek Corner
  'c1000001-0000-0000-0000-000000000031', // Italian Specialties
  ...PASTAS,
  'c1000001-0000-0000-0000-000000000033', // Signature Dishes
  'c1000001-0000-0000-0000-000000000034', // Seafood
  ...SAUTEED,
];
const AGLIO_E_OLIO = '281793e7-ab8d-4dcc-8a43-7eb24f7a5342'; // solo aceite y ajo

const BUCCANEER_NOTE_CHIPS: NoteChipRule[] = [
  // Café y té (no la categoría entera: ahí también están las sodas).
  // Los fríos van por id: ya no hay una pregunta que los distinga.
  {
    productIds: [
      '86eb2c6f-4769-4ecc-8244-d0850709e599', // Iced Coffee
      '8087441d-f826-44b7-8688-d7741867ffa0', // Iced Tea
    ],
    chips: [
      { en: '1 sugar', es: '1 de azúcar' },
      { en: '3 sugars', es: '3 de azúcar' },
      { en: 'Light milk', es: 'Poca leche' },
    ],
  },
  {
    whenGroup: 'Sugar in it?',
    chips: [
      { en: '1 sugar', es: '1 de azúcar' },
      { en: '3 sugars', es: '3 de azúcar' },
      { en: 'Extra hot', es: 'Bien caliente' },
      { en: 'Light milk', es: 'Poca leche' },
    ],
  },
  // Pedro 2026-12-10: botoncito que no va con el plato = se saca. Las reglas
  // por plato van ANTES de la de su categoría (gana la primera que calza).
  {
    productIds: ['f2d042db-7029-4f83-8e7a-a301c754b03a'], // Pizza Burger: English muffin, no bun
    chips: [
      { en: 'Cut in half', es: 'Cortada a la mitad' },
      { en: 'Well toasted', es: 'Bien tostado' },
      { en: 'Extra pickles', es: 'Pepinillos extra' },
    ],
  },
  {
    categoryIds: BURGERS,
    chips: [
      { en: 'Cut in half', es: 'Cortada a la mitad' },
      { en: 'Bun well toasted', es: 'Pan bien tostado' },
      { en: 'Extra pickles', es: 'Pepinillos extra' },
    ],
  },
  {
    productIds: ['5953e000-5307-4213-a28f-0a5cd2db2c3f'], // Monte Cristo: es French toast
    chips: [{ en: 'Cut in half', es: 'Cortado a la mitad' }],
  },
  {
    productIds: [
      'e2f41964-1c9a-429e-94ae-5744a8c5b364', // Fried Filet of Sole (abierto)
      'e33aa940-c981-4080-970c-18f5de1e3790', // Fried Tilapia Filet (abierto)
      'a99085ed-9bc1-4667-900b-8cb0f17ca568', // Open Romanian Steak
    ],
    chips: [{ en: 'Well toasted', es: 'Bien tostado' }],
  },
  // "Extra pickles" solo donde el plato trae pickle (lo dice la descripción).
  {
    categoryIds: SANDWICHES_WITH_PICKLE,
    productIds: ['67de0a53-d6f6-425b-9932-2b2322517040'], // Cuban Sandwich
    chips: [
      { en: 'Cut in half', es: 'Cortado a la mitad' },
      { en: 'Well toasted', es: 'Bien tostado' },
      { en: 'Extra pickles', es: 'Pepinillos extra' },
    ],
  },
  {
    categoryIds: SANDWICHES,
    chips: [
      { en: 'Cut in half', es: 'Cortado a la mitad' },
      { en: 'Well toasted', es: 'Bien tostado' },
    ],
  },
  // Pedro 2026-12-06: el hash a veces lo piden bien cocido (antes que la regla de huevos).
  // Sin "Well done" suelto: los huevos ya se piden en su pregunta.
  {
    productIds: ['378c6b46-1d74-4466-85d1-f76535b13cbf'], // Corned Beef Hash & Two Eggs
    chips: [
      { en: 'Hash well done', es: 'Hash bien cocido' },
      { en: 'Extra crispy home fries', es: 'Home fries bien doradas' },
    ],
  },
  {
    productIds: ['39f3eb4d-337f-458f-a58d-da8c922e48a3'], // Corned Beef Hash (side)
    chips: [{ en: 'Well done', es: 'Bien cocido' }],
  },
  {
    productIds: [
      'c278d57d-5532-4ba5-a503-a37d3ba62d2b', // Avocado Toast (sin home fries)
      '3aaf98df-892e-4e32-ae4f-43ed96c754ad', // Avocado Toast with Smoked Salmon
    ],
    chips: [],
  },
  // Omelettes: "bien cocido" es del omelette. En los platos de huevos sueltos
  // no va: la cocción de los huevos ya es pregunta y "Well done" con steak confunde.
  {
    categoryIds: OMELETTES,
    chips: [
      { en: 'Extra crispy home fries', es: 'Home fries bien doradas' },
      { en: 'Well done', es: 'Bien cocido' },
    ],
  },
  {
    categoryIds: [FARM_FRESH_EGGS],
    chips: [{ en: 'Extra crispy home fries', es: 'Home fries bien doradas' }],
  },
  {
    categoryIds: SALADS,
    exceptProductIds: ['5616a591-bd19-4bc7-bb41-bf3ee22a22a1'], // Chopped Buffalo: ya viene picada
    chips: [
      { en: 'Chopped', es: 'Picada' },
      // La Caesar ya lo pregunta; BBQ Ranch y Buffalo vienen mezcladas.
      { en: 'Dressing in the salad', es: 'Aderezo mezclado', hideIfGroups: ['in the salad or on the side', 'dressing on the side', 'dressing in the salad'] },
    ],
  },
  // Pancakes/waffles/French toast no tienen: syrup y mantequilla ya van aparte siempre.
  // Salvo los 3 deluxe (Pedro 2026-12-06, #7): la cocción del bacon y la salchicha
  // dejó de ser pregunta y pasa a nota.
  {
    productIds: [
      '06b09719-dd62-4b91-9408-2d05fb768e01', // Lumberjack
      '8a55cb4d-3dd3-4056-87f9-9507d1898c6e', // Belgian Waffle Deluxe
      '69bb7603-ca1c-4a42-8846-4ac56803a08d', // French Toast Deluxe
    ],
    chips: [
      { en: 'Crispy bacon', es: 'Bacon crocante' },
      { en: 'Soft bacon', es: 'Bacon suave' },
      { en: 'Well done sausage', es: 'Salchicha bien cocida' },
      { en: 'Split sausage', es: 'Salchicha abierta' },
    ],
  },
  { categoryIds: SAUTEED, chips: [{ en: 'Sauce on the side', es: 'Salsa aparte' }] },
  {
    categoryIds: PASTAS,
    exceptProductIds: [AGLIO_E_OLIO],
    chips: [{ en: 'Light sauce', es: 'Poca salsa' }],
  },
];

const OVERRIDES: Record<string, StoreOverrides> = {
  buccaneer: {
    optimizeImages: true,
    /** Long menu: show “back to top” in the mobile category bar when scrolled. */
    showScrollTop: true,
    /** 408 productos en 47 categorías: el buscador léxico se queda corto ante
     *  pedidos por propiedad ("algo liviano") en vez de por nombre de plato. */
    naturalSearch: true,
    /** Demo privada con el nombre de un negocio real que NO es cliente:
     *  no debe aparecer cuando alguien busca "Buccaneer Diner" en Google. */
    noindex: true,
    /** El letrero del techo de noche (wordmark del sitio, buccaneer-v2). */
    emailHeaderImageUrl: 'https://menius.app/email/buccaneer-header-v1.png',
    noteChips: BUCCANEER_NOTE_CHIPS,
    /** Pedro 2026-12-01: le gustaron los cuadritos del piloto → todos los platos. */
    chipsGrid: true,
    trackerTicket: true,
    /** La bolsa blanca de plástico THANK YOU de NY (impresión genérica de la industria) y cajas kraft. */
    trackerPackaging: { bag: 'plastic-white', print: 'thank-you', containers: 'kraft' },
    /** Prueba de Pedro 2026-12-01 con un solo plato antes de pasarlo al resto. */
    extrasVisibleProductIds: ['565a2d35-5bea-4b9b-a990-710e9bab7169'], // Ham & Cheese Omelette
    /** Pedro 2026-12-01: extras a la vista en los sándwiches (18–26 escondidos
     *  en el buscador por plato), paninis y wraps. */
    /** Pedro 2026-12-01: botones Add-ons | Sides (maqueta QkXPaLVGMEuuNncEJqELNH). */
    sidesTab: {
      sidesCategoryIds: ['c1000001-0000-0000-0000-000000000020'], // Side Orders
      rules: [
        {
          categoryIds: BREAKFAST,
          first: ['Home Fries', 'Side of Bacon', 'Side of Sausage', 'Side of Turkey Bacon', 'Side of Turkey Sausage', 'Side of Canadian Bacon', 'Side of Ham', 'Corned Beef Hash', 'Side of Toast', 'Side of 7 Grain Toast', 'Side of Grits', 'Sliced Avocado'],
        },
        // Pedro 2026-12-02: los egg sandwiches son de desayuno → sides de desayuno.
        {
          categoryIds: [EGG_SANDWICHES],
          first: ['Home Fries', 'Side of Bacon', 'Side of Sausage', 'Side of Turkey Bacon', 'Side of Turkey Sausage', 'Side of Canadian Bacon', 'Side of Ham', 'Corned Beef Hash', 'Sliced Avocado'],
        },
        // Los que ya vienen con coleslaw: se puede pedir más.
        {
          categoryIds: [...BURGERS, ...SANDWICHES_WITH_COLESLAW],
          first: ['French Fries', 'Waffle Fries', 'Sweet Potato Fries', 'Loaded French Fries', 'Onion Rings', 'Fried Plantains (Tostones)', 'Coleslaw', 'Potato Salad', 'Lettuce & Tomato Salad', 'Tossed Salad', 'Side of Bacon'],
        },
        // Pedro 2026-12-02: donde el plato no trae coleslaw, no se sugiere arriba
        // (sigue en "See all sides").
        {
          categoryIds: [
            ...SANDWICHES.filter((id) => id !== EGG_SANDWICHES && !SANDWICHES_WITH_COLESLAW.includes(id)),
            ...WRAPS,
            'c1000001-0000-0000-0000-000000000027' /* Hot Open */,
          ],
          first: ['French Fries', 'Waffle Fries', 'Sweet Potato Fries', 'Loaded French Fries', 'Onion Rings', 'Fried Plantains (Tostones)', 'Potato Salad', 'Lettuce & Tomato Salad', 'Tossed Salad', 'Side of Bacon'],
        },
        // Pedro 2026-12-06: las ensaladas no tenían el botón Sides.
        {
          categoryIds: SALADS,
          first: ['Basket of Bread', 'Side of Pita', 'French Fries', 'Sweet Potato Fries', 'Onion Rings', 'Sliced Avocado', 'Side of Bacon', 'Feta Cheese', 'Potato Salad'],
        },
        {
          categoryIds: DINNER,
          first: ['Baked Potato', 'Mashed Potatoes', 'French Fries', 'Sweet Potato Fries', 'Onion Rings', 'Side of Rice', 'Vegetable of the Day', 'Broccoli with Cheese', 'Spaghetti', 'Tossed Salad', 'Basket of Bread'],
        },
      ],
    },
    /** Ficha como el POS: piloto en 10 platos (Pedro 2026-12-05), en todo el menú desde 2026-12-06. */
    posSheetAll: true,
    /** Pizarra de las fotos (mediana medida en 10 fotos, 2026-12-15) y el
     *  mármol de la portada (color promedio). */
    photoBackdrop: '#161d20',
    coverBackdrop: '#cbb199',
    extrasVisibleCategoryIds: [
      ...SANDWICHES,
      /** Pedro 2026-12-11: en las burgers también, para que lo que repite otra burger
       *  de la carta (queso en la Beef, bacon en la Cheeseburger…) se agregue abajo. */
      ...BURGERS,
      'c1000001-0000-0000-0000-000000000026', // Panini and Wrap Corner
      '07945cb8-ad4d-4430-8f7e-c66748f57282', // Wraps & Burritos
    ],
  },
  /** Tienda de pruebas de pagos de Pedro: no es un restaurante real, no va a
   *  Google ni a las IA (estaba indexada y era la única tienda en el sitemap). */
  'test-kitchen-menius': {
    noindex: true,
  },
  // Restaurante ficticio para los revisores de las tiendas de apps y las capturas.
  'harbor-diner': {
    noindex: true,
    demoStore: true,
  },
  // Configuración para el nuevo modo de alta conversión (ejemplo)
  // ¡Recuerda reemplazar los IDs de producto con IDs reales de tu base de datos!
  'demo-lechona-store': {
    layout_mode: 'high_conversion',
    heroProductId: '00000000-0000-0000-0000-000000000001', // ID de un producto principal de tu BD
    packProductIds: [
      '00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000003',
      '00000000-0000-0000-0000-000000000004',
    ], // IDs de los productos que serán opciones de paquetes
  },
};

/** Lo que trae toda tienda (demos y registros nuevos incluidos) salvo que su
 *  entrada en OVERRIDES diga otra cosa. Salieron del piloto de Buccaneer y no
 *  dependen de su menú (Pedro, 2026-12-09). Los botoncitos de nota, el botón
 *  Sides y los extras a la vista siguen por tienda: están armados con sus platos. */
const DEFAULTS: StoreOverrides = {
  chipsGrid: true,
  trackerTicket: true,
  posSheetAll: true,
};

// Mismo objeto por tienda en cada llamada (va como value de StoreConfigProvider).
// Solo se guardan las tiendas de OVERRIDES: el slug viene de la URL.
const RESOLVED: Record<string, StoreOverrides> = Object.fromEntries(
  Object.entries(OVERRIDES).map(([slug, o]) => [slug, { ...DEFAULTS, ...o }]),
);

export function getStoreOverrides(slug: string): StoreOverrides {
  return Object.hasOwn(RESOLVED, slug) ? RESOLVED[slug] : DEFAULTS;
}
