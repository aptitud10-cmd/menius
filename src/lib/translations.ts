// ============================================================
// MENIUS — UI Translations (es / en)
// Used by MenuShell to render in the restaurant's language
// ============================================================

export type Locale = string;

export interface Translations {
  // Header & status
  open: string;
  closed: string;
  // Categories
  allCategories: string;
  // Product cards
  popular: string;
  addToCart: string;
  // Product modal
  variant: string;
  extras: string;
  specialNotes: string;
  specialNotesPlaceholder: string;
  add: string;
  // Cart
  yourCart: string;
  cartEmpty: string;
  cartEmptyDesc: string;
  upsellTitle: string;
  total: string;
  totalCharged: string;
  subtotal: string;
  discount: string;
  sendOrder: string;
  // Checkout
  checkout: string;
  placeOrder: string;
  yourName: string;
  yourNamePlaceholder: string;
  orderNotes: string;
  orderNotesPlaceholder: string;
  promoCode: string;
  promoCodePlaceholder: string;
  apply: string;
  confirmOrder: string;
  sending: string;
  backToCart: string;
  // Order confirmed
  orderSent: string;
  orderSentDesc: string;
  payNow: string;
  completePaymentTitle: string;
  completePaymentDesc: string;
  totalToPay: string;
  redirecting: string;
  trackOrder: string;
  backToMenu: string;
  // Reviews
  reviews: string;
  writeReview: string;
  beFirstReview: string;
  yourNameReview: string;
  whatDidYouThink: string;
  send: string;
  cancel: string;
  thankYouReview: string;
  addedToCart: string;
  // Bottom bar
  viewCart: string;
  items: string;
  itemSingular: string;
  // Info modal
  schedule: string;
  closedDay: string;
  noInfoAvailable: string;
  // Demo banner
  demoInteractive: string;
  wantThisForYours: string;
  createFree: string;
  // Footer
  poweredBy: string;
  // Days
  monday: string;
  tuesday: string;
  wednesday: string;
  thursday: string;
  friday: string;
  saturday: string;
  sunday: string;
  // Menu
  noProductsYet: string;
  customize: string;
  filterAll: string;
  filterPopular: string;
  filterWithOptions: string;
  /** Long menus (e.g. store override): scroll to top */
  backToTop: string;
  // Search
  searchPlaceholder: string;
  searchSuggestions: string;
  noResults: string;
  // Order type
  orderType: string;
  dineIn: string;
  pickup: string;
  delivery: string;
  deliveryAddress: string;
  deliveryAddressPlaceholder: string;
  // Payment
  paymentMethod: string;
  payCash: string;
  payOnline: string;
  // Phone
  yourPhone: string;
  yourPhonePlaceholder: string;
  // Email
  yourEmail: string;
  yourEmailPlaceholder: string;
  // Cart panel
  myOrder: string;
  edit: string;
  clearCart: string;
  clearCartConfirm: string;
  // Order tracker
  backToMenuShort: string;
  optional: string;
  // Welcome screen
  welcomeTo: string;
  howToReceive: string;
  dineInDesc: string;
  pickupDesc: string;
  deliveryDesc: string;
  // Cart — dynamic strings
  reorderLastOrder: string;
  reorderChooseOptions: string;
  /** Prefix before the dishes of the last order that can't be ordered right now. */
  reorderUnavailable: string;
  tapToRemove: string;
  youMayAlsoLike: string;
  peopleAlsoOrder: string;
  freeDelivery: string;
  deliveryIfSelected: string;
  taxAtCheckout: string;
  deliveryMinimum: string;
  deliveryMinimumMissing: string;
  // Product sheet
  maxReached: string;
  itemNotesLabel: string;
  itemNotesPlaceholder: string;
  added: string;
  updateItem: string;
  editItem: string;
  /** CTA label while required groups are still missing picks ("Choose 2 more"). */
  chooseMore: (n: number) => string;
  /** Hint under a single-choice group that arrives preselected ("Standard: Home Fries"). */
  standardChoice: (name: string) => string;
  /** Ficha como el POS: línea plegada de una respuesta ("Toast · Rye Toast · Change"). */
  posChange: string;
  /** Título de la lista de agregados con precio. */
  posIncludedTitle: string;
  posAddonsTitle: string;
  /** Fila de los extras viejos (product.extras) dentro de Add-ons: no puede llamarse igual que la sección. */
  posLegacyExtrasRow: string;
  posAddonsSub: string;
  /** Fila de agregado sin elegir: el precio más bajo de sus opciones. */
  posFrom: (price: string) => string;
  /** "Toast: Rye Toast. Change" para lectores de pantalla. */
  posChangeLabel: (question: string, answer: string) => string;
  /** Línea que junta "Remove anything?" y "Hold the lettuce…": "Ingredients · As it comes". */
  posLeaveOut: string;
  posLeaveOutNothing: string;
  /** Pie de la pregunta abierta: "Done · 2 removed" (contador en vivo de lo sacado). */
  posDoneRemoved: (n: number) => string;
  /** Pie de una fila de Add-ons abierta: "Done · 2 added". */
  posDoneAdded: (n: number) => string;
  /** Tarjeta plegada en Regular: venta directa en vez de "Change". */
  posMakeDeluxe: string;
  posMakeDeluxeLabel: (price: string) => string;
  /** "Grits: 5:30–11 AM only" — tapped an option outside its hours. */
  optionHoursOnly: (name: string, hours: string) => string;
  /** Option linked to a dish that sold out today ("Lentil" in "Which soup?"). */
  optionSoldOutToday: string;
  optionSoldOutNotice: (name: string) => string;
  /** Buscador de agregados de la hoja ("Add something else"). */
  addonSearchPlaceholder: (examples: string) => string;
  addonSearchLabel: string;
  /** Lo buscado ya es una pregunta del plato: "Already above · Would you like to add meat?" */
  addonSearchAbove: (question: string) => string;
  addonSearchAboveShort: string;
  addonSearchOnPlate: string;
  addonSearchShowAll: (count: number) => string;
  addonSearchMax: (max: number) => string;
  addonSearchNoExtras: string;
  addonSearchGoTo: string;
  addonSearchNone: (query: string) => string;
  /** Condimento o indicación ("ketchup", "no onions") que el plato no tiene como opción. */
  addonSearchNoteOnly: (query: string) => string;
  /** En la fila de un producto del menú ya elegido (se agrega con el botón verde). */
  addonSearchAdded: (qty: number) => string;
  addonSearchSeparateDish: (name: string) => string;
  /** Títulos de los extras a la vista (piloto extrasVisibleProductIds). */
  addonKindMeats: string;
  addonKindVeggies: string;
  addonKindCheese: string;
  addonKindOther: string;
  /** Botones que abren cada grilla debajo del buscador. */
  addonTabAddons: string;
  addonTabSides: string;
  sideKindPotatoes: string;
  sideKindSalads: string;
  sideKindBread: string;
  sidesSeeAll: (n: number) => string;
  sidesSeeFewer: string;
  /** Debajo del botón verde: los sides van como renglones aparte. */
  sidesSeparate: (names: string) => string;
  addItems: (n: number) => string;
  addonSearchToNotes: string;
  addonSearchClear: string;
  addonSearchRemove: (name: string) => string;
  /** Card label for a dish outside its hours: "Served 5:30–11 AM". */
  servedHours: (hours: string) => string;
  /** Badge on a required group once it is satisfied. */
  groupDone: string;
  groupRequired: string;
  goesWellWith: string;
  completeYourOrder: string;
  /** Header cart button + confirmation card (tablet/desktop). */
  addedToYourOrder: string;
  viewOrder: string;
  openOrderAria: (count: number) => string;
  addToOrder: string;
  addonSearchQueued: (name: string) => string;
  /** 2nd and later dishes in the "Goes well with" line. */
  addonSearchQueuedThen: (name: string) => string;
  addonSearchUnqueue: string;
  addonSearchTitle: string;
  addonSearchSub: string;
  addonSearchExampleDrink: string;
  addonSearchOnDish: string;
  addonSearchToOrder: string;
  addonSearchAddToOrder: string;
  addonSearchPickCancel: string;
  addonSearchPickLoading: string;
  addonSearchPickError: string;
  addonSearchPickRetry: string;
  addonSearchSentToOrder: (names: string) => string;
  goesWellWithSub: string;
  menuSheetTitle: string;
  searchDishes: (n: number) => string;
  menuSections: string;
  yourOrder: string;
  // Product card
  soldOut: string;
  unavailable: string;
  addedShort: string;
  fromPrice: string;
  // Favorites
  favoritesTitle: string;
  noFavoritesYet: string;
  noFavoritesHint: string;
  // Diet filter
  noDietMatch: string;
  viewFullMenu: string;
  // Reviews section
  customersTestimonial: string;
  // Restaurant info footer
  addressLabel: string;
  getDirections: string;
  open24h: string;
  infoShort: string;
  everyDay: string;
  specialHours: string;
  reviewsLatestNote: string;
  seeAll: string;
  phoneLabel: string;
  sendWhatsApp: string;
  // Catalog & search
  resultSingular: string;
  resultPlural: string;
  tryDifferentSearch: string;
  // Cart toasts
  addedCartSuffix: string;
  // Limits
  // Popular section title
  popularItems: string;
  // Review page
  reviewSelectRating: string;
  reviewAnonymous: string;
  reviewError: string;
  reviewHelp: string;
  reviewAppreciate: string;
  reviewTapStar: string;
  reviewYourName: string;
  reviewAnonymousPlaceholder: string;
  reviewComments: string;
  reviewTellUs: string;
  reviewSubmitting: string;
  reviewSubmit: string;
  reviewThankYou: string;
  reviewThankYouHelp: string;
  reviewThankYouAppreciate: string;
  reviewGoogleCta: string;
  reviewGoogleHint: string;
  starLabel1: string;
  starLabel2: string;
  starLabel3: string;
  starLabel4: string;
  starLabel5: string;
  // Install banner (PWA)
  installApp: string;
  installQuickAccess: string;
  installClose: string;
  installInstalling: string;
  installAdd: string;
  installIosTitle: string;
  installIosThen: string;
  installIosAddToHome: string;
  // Menu update banner
  menuUpdated: string;
  menuReload: string;
  // Payment success / orden error page
  paymentReceived: string;
  paymentSuccess: string;
  paymentPreparing: string;
  paymentWhatsNext: string;
  paymentRestaurantReceived: string;
  paymentEmailConfirmation: string;
  paymentRetryView: string;
  paymentViewStatus: string;
  orderLoadError: string;
  orderLoadErrorDesc: string;
  tryAgain: string;
  // Order history
  myOrders: string;
  orderHistorySearch: string;
  orderHistoryDesc: string;
  orderInvalidEmail: string;
  orderConnectionError: string;
  orderHistoryNeedsToken: string;
  orderNotFound: string;
  orderNotFoundDesc: string;
  orderMakeOrder: string;
  orderReordered: string;
  orderReorder: string;
  statusPending: string;
  statusConfirmed: string;
  statusPreparing: string;
  statusReady: string;
  statusDelivered: string;
  statusCancelled: string;
  // MenuShell
  browseCategoriesAriaLabel: string;
  skipToMenu: string;
  scrollLeftAriaLabel: string;
  scrollRightAriaLabel: string;
  youreAt: string;
  tableWord: string;
  installIosTap: string;
  dismiss: string;
  tryDifferentKeyword: string;
  todayLabel: string;
  yesterdayLabel: string;
  daysAgoLabel: string;
  weeksAgoLabel: string;
  seeOnGoogleMaps: string;
  visitWebsite: string;
  backToWebsite: string;
  closeSearch: string;
  clearSearch: string;
  searching: string;
  clearFilters: string;
  continueOrderItems: string;
  ordersPaused: string;
  changeLanguageAriaLabel: string;
  exploreMenu: string;
  jumpToSection: string;
  itemsUpdatedAlert: string;
  // CheckoutPageClient — validation
  validationNameRequired: string;
  validationNameMinLength: string;
  validationPhoneRequired: string;
  validationPhoneInvalid: string;
  validationEmailRequired: string;
  validationEmailInvalid: string;
  validationAddressRequired: string;
  validationErrorPromo: string;
  validationNamePhoneRequired: string;
  validationNameOnlyRequired: string;
  validationEmailRequiredOrder: string;
  validationDeliveryAddressRequired: string;
  validationTableRequired: string;
  tableRequiredShort: string;
  deliveryPickFromList: string;
  validationDineInOnlyItems: string;
  dineInOnlyBadge: string;
  // CheckoutPageClient — network errors
  noConnectionRetry: string;
  noConnectionPayment: string;
  // CheckoutPageClient — mientras abre el seguimiento tras pedir/pagar
  openingOrder: string;
  // CheckoutPageClient — notes prefix
  arrivesLabel: string;
  // CheckoutPageClient — demo/payment step
  securePayment: string;
  testModeDemo: string;
  orderSummaryLabel: string;
  nameOnCard: string;
  cardFullNamePlaceholder: string;
  cardInformation: string;
  processingLabel: string;
  payAmountPrefix: string;
  backToForm: string;
  secureEncryptedPayment: string;
  termsLabel: string;
  privacyLabel: string;
  // CheckoutPageClient — confirmation
  redirectingToTracking: string;
  estimatedDelivery: string;
  readyInApprox: string;
  payWithWompi: string;
  payWithMercadoPago: string;
  trackOrderLive: string;
  shareWithFriends: string;
  shareMoreItems: (n: number) => string;
  shareTitle: (restaurantName: string) => string;
  shareMessage: (restaurantName: string, itemsList: string, moreItems: string, currency: string, total: string, orderNumber: string, menuUrl: string) => string;
  hungerModeMsg: string;
  // CheckoutPageClient — form header/sections
  payLabel: string;
  secureLabel: string;
  yourOrderSection: string;
  yourInfoSection: string;
  infoSaved: string;
  emailHint: string;
  includeUtensils: string;
  scheduleForLater: string;
  rememberMeLabel: string;
  /** Consentimiento de marketing (destildado por defecto). {name} = restaurante. */
  marketingOptInLabel: string;
  paymentSection: string;
  // CheckoutPageClient — loyalty
  youHavePoints: string;
  ofDiscount: string;
  loyaltyApplied: string;
  redeemLabel: string;
  havePromoCode: string;
  applyingLabel: string;
  addTipQuestion: string;
  tipTitleTeam: string;
  tipTitleDriver: string;
  tipHintTeam: string;
  tipHintDriver: string;
  /** Only when the owner says they pay the card fee on tips (tip_settings.full_to_staff). */
  tipHintTeamFull: string;
  tipHintDriverFull: string;
  tipNone: string;
  tipOther: string;
  tipCustomLabel: string;
  ckYourOrder: string;
  ckViewDetails: string;
  ckHideDetails: string;
  ckDeliverTo: string;
  ckAddAddress: string;
  ckAddressTitle: string;
  ckAddressMap: string;
  ckUseAddress: string;
  ckWhen: string;
  ckAsap: string;
  ckReadyIn: string;
  ckArrivesIn: string;
  ckWhenTitle: string;
  ckScheduleLater: string;
  ckContact: string;
  ckAddContact: string;
  /** En mesa no se pide teléfono (2026-11-19). */
  ckAddName: string;
  ckContactTitle: string;
  ckNote: string;
  /** Aviso de alergias del menú (NY Public Health Law §1356: la frase en inglés es la de la ley). */
  allergyNotice: string;
  allergyNoticeHow: string;
  ckAllergy: string;
  ckAllergyAdd: string;
  ckAllergyTitle: string;
  ckAllergyOther: string;
  ckAllergyOtherPlaceholder: string;
  ckAllergyInfo: string;
  ckPromoApplied: string;
  ckUtensilsTitle: string;
  ckUtensilsSub: string;
  ckPayNow: string;
  ckPayCash: string;
  ckCashPickup: string;
  ckCashDelivery: string;
  ckCashDineIn: string;
  ckCashTip: string;
  ckRefunds: string;
  cartCashOnly: string;
  ckCashOnly: string;
  ckChangeQuestion: string;
  ckExact: string;
  ckPaysWith: string;
  ckOnlineHint: string;
  ckContinue: string;
  ckAddItems: string;
  ckDone: string;
  ckRemove: string;
  ckLegal: string;
  ckPrivacy: string;
  /** Enlace a la declaración de accesibilidad (pie del menú y checkout). */
  accessibilityLink: string;
  ckCall: string;
  ckTable: string;
  ckTableSub: string;
  ckTableTitle: string;
  ckLoyalty: string;
  ckClosedNow: string;
  storeOpensAt: string;
  storeOpensTomorrowAt: string;
  storeOpensDayAt: string;
  storeScheduleHint: string;
  storePausedTitle: string;
  storeBackAt: string;
  ckClosedBanner: string;
  ckScheduleCta: string;
  ckClosedAtTime: string;
  ckTimeTooSoon: string;
  ckNeedsNotice: string;
  ckNoticeDays: string;
  ckNoticeHours: string;
  ckUnitLabel: string;
  ckUnitPlaceholder: string;
  ckChangeTime: string;
  ckPaused: string;
  ckPausedCta: string;
  ckNoPayment: string;
  ckNoPaymentCta: string;
  ckFixAddress: string;
  ckFixContact: string;
  ckPickupAt: string;
  ckReviewItems: string;
  ckEditInMenu: string;
  /** Al abrir el checkout: opciones del carrito que ya no valen (lib/cart-freshness). */
  ckOptionsChanged: (dishes: string) => string;
  ckDateTime: string;
  // CheckoutPageClient — CTA / footer
  retryingLabel: string;
  retryingBanner: string;
  completeFormToContinue: string;
  placeOrderAriaLabel: string;
  retryLabel: string;
  // CheckoutPageClient — dine_in fields
  tableQuestion: string;
  arrivalTimeQuestion: string;
  tablePlaceholder: string;
  decreaseQuantity: string;
  increaseQuantity: string;
  // CheckoutPageClient — totals
  deliveryLabel: string;
  freeLabel: string;
  tipLabel: string;
  includedLabel: string;
  pointsLabel: string;
  // ReservationWidget
  reserveTable: string;
  reservationSubmitted: string;
  reservationConfirmDesc: string;
  reservationConnectionError: string;
  labelName: string;
  labelNamePlaceholder: string;
  labelGuests: string;
  labelDate: string;
  labelTime: string;
  labelTimeSelect: string;
  labelPhone: string;
  labelEmail: string;
  labelNotes: string;
  labelNotesPlaceholder: string;
  reservationSubmitting: string;
  reservationBookTable: string;
  // CartPanel — aria-labels
  closeCart: string;
  confirmRemove: string;
  removeItem: string;
  // CartPanel — undo toast + loyalty banner (mobile UX pass)
  cartItemRemoved: string;
  cartUndo: string;
  loyaltyCartProgress: (points: number, left: number) => string;
  loyaltyCartAvailable: (points: number) => string;
  // DeliveryMap
  mapDeliveryAddress: string;
  mapRemaining: string;
  mapCalculating: string;
  mapDriverOnWay: (eta: number) => string;
  mapDriverLive: string;
  mapOpenInMaps: string;
  // ProductCardDesktop / ProductCardMobile — aria-labels & badges
  addToFavorites: string;
  removeFromFavorites: string;
  productNew: string;
  popularityTop1: string;
  popularityOrders: (n: number) => string;
  ariaCustomize: (name: string) => string;
  ariaAdd: (name: string) => string;
  // MenuHeaderMobile — aria-labels
  goBack: string;
  searchProducts: string;
  // not-found page
  notFoundTitle: string;
  notFoundDesc: string;
  notFoundGoHome: string;
  notFoundViewDemo: string;
  // Sprint 3.2 — Recommendations "Para ti"
  forYouTitle: string;
  forYouLastOrder: string;
  forYouSuggested: string;
  // RepeatOrderButton
  repeatLastOrder: string;
  repeatYourLastOrder: string;
  repeatOrderNumber: (n: string | number) => string;
  repeatSomeUnavailable: string;
  repeatPriceUpdated: string;
  repeatAddItemsToCart: (n: number) => string;
  repeatNeedsCustomization: string;
  repeatBrowseMenu: string;
  repeatDontShowAgain: string;
  repeatDismiss: string;
  close: string;
}

const es: Translations = {
  open: 'Abierto',
  closed: 'Cerrado',
  allCategories: 'Todas',
  popular: 'Popular',
  addToCart: 'Agregar',
  variant: 'Variante',
  extras: 'Extras',
  specialNotes: 'Notas especiales',
  specialNotesPlaceholder: 'Notas especiales...',
  add: 'Agregar',
  yourCart: 'Tu carrito',
  cartEmpty: 'Tu carrito está vacío',
  cartEmptyDesc: 'Agrega productos del menú para comenzar tu pedido',
  upsellTitle: 'También te puede gustar',
  total: 'Total',
  totalCharged: 'Total cobrado',
  subtotal: 'Subtotal',
  discount: 'Descuento',
  sendOrder: 'Enviar pedido',
  checkout: 'Completar pedido',
  placeOrder: 'Ir a pagar',
  yourName: 'Tu nombre',
  yourNamePlaceholder: '¿Cómo te llamas?',
  orderNotes: 'Notas',
  orderNotesPlaceholder: 'Instrucciones especiales...',
  promoCode: 'Código de descuento',
  promoCodePlaceholder: 'Ej: BIENVENIDO20',
  apply: 'Aplicar',
  confirmOrder: 'Confirmar pedido',
  sending: 'Enviando...',
  backToCart: 'Volver al carrito',
  orderSent: '¡Pedido enviado!',
  orderSentDesc: 'Tu pedido está en camino a la cocina',
  payNow: 'Pagar ahora',
  completePaymentTitle: 'Completá tu pago',
  completePaymentDesc: 'Tu pedido llega a la cocina apenas se confirme el pago.',
  totalToPay: 'Total a pagar',
  redirecting: 'Redirigiendo...',
  trackOrder: 'Seguir mi pedido',
  backToMenu: 'Volver al menú',
  reviews: 'reseñas',
  writeReview: 'Escribir reseña',
  beFirstReview: 'Sé el primero en dejar una reseña',
  yourNameReview: 'Tu nombre',
  whatDidYouThink: '¿Qué te pareció?',
  send: 'Enviar',
  cancel: 'Cancelar',
  thankYouReview: '¡Gracias por tu reseña!',
  addedToCart: 'Agregado al carrito',
  viewCart: 'Ver carrito',
  items: 'artículos',
  itemSingular: 'artículo',
  schedule: 'Horario',
  closedDay: 'Cerrado',
  noInfoAvailable: 'No hay información adicional disponible',
  demoInteractive: 'Esto es un demo interactivo.',
  wantThisForYours: '¿Quieres esto para tu restaurante?',
  createFree: 'Crear gratis',
  poweredBy: 'Hecho con',
  monday: 'Lunes',
  tuesday: 'Martes',
  wednesday: 'Miércoles',
  thursday: 'Jueves',
  friday: 'Viernes',
  saturday: 'Sábado',
  sunday: 'Domingo',
  noProductsYet: 'Este menú aún no tiene productos',
  customize: 'Personalizar',
  filterAll: 'Todos',
  filterPopular: 'Populares',
  filterWithOptions: 'Con opciones',
  backToTop: 'Volver arriba',
  searchPlaceholder: 'Buscar platillos...',
  searchSuggestions: 'Explorar categorías',
  noResults: 'No se encontraron resultados',
  orderType: 'Tipo de orden',
  dineIn: 'En el restaurante',
  pickup: 'Para recoger',
  delivery: 'Delivery',
  deliveryAddress: 'Dirección de entrega',
  deliveryAddressPlaceholder: 'Calle, número, colonia...',
  paymentMethod: 'Método de pago',
  payCash: 'Pago en caja / efectivo',
  payOnline: 'Pagar en línea',
  yourPhone: 'Tu teléfono',
  yourPhonePlaceholder: 'Para que el restaurante te contacte',
  yourEmail: 'Tu email',
  yourEmailPlaceholder: 'Para recibir confirmación',
  myOrder: 'Mi Pedido',
  edit: 'Editar',
  clearCart: 'Vaciar carrito',
  clearCartConfirm: '¿Vaciar el carrito? Toca de nuevo para confirmar.',
  backToMenuShort: 'Volver al menú',
  optional: 'opcional',
  welcomeTo: 'Bienvenido a',
  howToReceive: '¿Cómo deseas recibir tu pedido?',
  dineInDesc: 'Pide desde tu mesa',
  pickupDesc: 'Ordena y recoge en persona',
  deliveryDesc: 'Recibe en tu dirección',
  reorderLastOrder: 'Repetir último pedido',
  reorderChooseOptions: 'Elige de nuevo las opciones de: ',
  reorderUnavailable: 'No disponible ahora: ',
  tapToRemove: 'Toca − de nuevo para eliminar',
  youMayAlsoLike: 'También te puede gustar',
  peopleAlsoOrder: 'También piden con esto',
  freeDelivery: 'Gratis',
  deliveryIfSelected: 'Envío (si eliges domicilio)',
  taxAtCheckout: 'Impuestos se suman al pagar',
  deliveryMinimum: 'Pedido mínimo para domicilio',
  deliveryMinimumMissing: 'Te falta agregar',
  maxReached: 'Máximo alcanzado',
  itemNotesLabel: 'Alguna indicación',
  itemNotesPlaceholder: '¿Algún pedido especial?',
  added: '✓ Agregado',
  updateItem: 'Actualizar',
  editItem: 'Editar producto',
  chooseMore: (n) => `Elige ${n} más`,
  standardChoice: (name) => `Por defecto: ${name} · toca otra para cambiar`,
  posChange: 'Cambiar',
  posIncludedTitle: 'Incluido en tu plato',
  posAddonsTitle: 'Extras',
  posLegacyExtrasRow: 'Agregados',
  posAddonsSub: 'Opcional · con costo extra',
  posFrom: (price) => `desde ${price}`,
  posChangeLabel: (question, answer) => `${question}: ${answer}. Cambiar`,
  posLeaveOut: 'Ingredientes',
  posLeaveOutNothing: 'Como viene',
  posDoneRemoved: (n) => `Listo · ${n} ${n === 1 ? 'quitado' : 'quitados'}`,
  posDoneAdded: (n) => `Listo · ${n} ${n === 1 ? 'agregado' : 'agregados'}`,
  posMakeDeluxe: 'Hazla Deluxe',
  posMakeDeluxeLabel: (price) => `Hazla Deluxe, ${price}`,
  optionHoursOnly: (name, hours) => `${name}: solo ${hours}`,
  optionSoldOutToday: 'Se acabó por hoy',
  optionSoldOutNotice: (name) => `${name} se acabó por hoy`,
  addonSearchPlaceholder: (examples) => `Busca: ${examples}…`,
  addonSearchLabel: 'Buscar un agregado',
  addonSearchAbove: (question) => `Ya está arriba · ${question}`,
  addonSearchAboveShort: 'Ya está arriba en las opciones del plato',
  addonSearchOnPlate: 'Va en el plato',
  addonSearchShowAll: (count) => `Ver todos (${count})`,
  addonSearchMax: (max) => `Máximo ${max}: quita uno primero`,
  addonSearchNoExtras: 'Este plato no tiene extras. Escribe lo que buscas.',
  addonSearchGoTo: 'Ver',
  addonSearchNone: (query) => `“${query}” no está en el menú.`,
  addonSearchNoteOnly: (query) => `“${query}” no es una opción de este plato: pídelo en las indicaciones y la cocina lo verá.`,
  addonSearchAdded: (qty) => (qty > 1 ? `Agregado · ${qty}` : 'Agregado'),
  addonSearchSeparateDish: (name) => `${name} es un plato aparte. Agrega este primero y después búscalo en el menú.`,
  addonKindMeats: 'Carnes',
  addonKindVeggies: 'Vegetales',
  addonKindCheese: 'Quesos',
  addonKindOther: 'Más',
  addonTabAddons: 'Agregados',
  addonTabSides: 'Acompañantes',
  sideKindPotatoes: 'Papas',
  sideKindSalads: 'Ensaladas',
  sideKindBread: 'Pan',
  sidesSeeAll: (n) => `Ver todos los acompañantes (${n})`,
  sidesSeeFewer: 'Ver menos',
  sidesSeparate: (names) => `Van aparte: ${names}`,
  addItems: (n) => `Agregar ${n}`,
  addonSearchToNotes: 'Escríbelo en Alguna indicación',
  addonSearchClear: 'Borrar búsqueda',
  addonSearchRemove: (name) => `Quitar ${name}`,
  servedHours: (hours) => `Se sirve ${hours}`,
  groupDone: 'Listo',
  groupRequired: 'Obligatorio',
  goesWellWith: 'Para acompañar',
  completeYourOrder: 'Completa tu pedido',
  addedToYourOrder: 'Agregado a tu pedido',
  viewOrder: 'Ver pedido',
  openOrderAria: (n) => (n === 0 ? 'Tu pedido, vacío' : `Tu pedido, ${n} ${n === 1 ? 'producto' : 'productos'}`),
  addToOrder: 'Agregar',
  addonSearchQueued: (name) => `${name} se abre cuando agregues este plato`,
  addonSearchQueuedThen: (name) => `Después, ${name}`,
  addonSearchUnqueue: 'Quitar',
  addonSearchTitle: 'Agrega lo que quieras',
  addonSearchSub: 'Extras para este plato o cualquier cosa del menú',
  addonSearchExampleDrink: 'una soda',
  addonSearchOnDish: 'En este plato',
  addonSearchToOrder: 'Agregar a tu pedido',
  addonSearchAddToOrder: 'Agregar',
  addonSearchPickCancel: 'Cerrar',
  addonSearchPickLoading: 'Cargando opciones…',
  addonSearchPickError: 'No se pudieron cargar las opciones.',
  addonSearchPickRetry: 'Reintentar',
  addonSearchSentToOrder: (names) => `${names}: agregado a tu pedido`,
  goesWellWithSub: 'Toca + para sumarlo a tu pedido',
  menuSheetTitle: 'Menú',
  searchDishes: (n) => `Buscar entre ${n} platos`,
  menuSections: 'Secciones',
  yourOrder: 'Tu pedido',
  soldOut: 'Agotado',
  unavailable: 'No disponible',
  addedShort: 'Listo',
  fromPrice: 'Desde',
  favoritesTitle: 'Favoritos',
  noFavoritesYet: 'Aún no tienes favoritos',
  noFavoritesHint: 'Toca el ♥ en un producto para guardarlo',
  noDietMatch: 'No hay productos con esta dieta',
  viewFullMenu: 'Ver todo el menú',
  customersTestimonial: 'Lo que dicen nuestros clientes',
  addressLabel: 'Dirección',
  getDirections: 'Cómo llegar',
  open24h: 'Abierto 24 horas',
  infoShort: 'Info',
  everyDay: 'Todos los días',
  specialHours: 'Horario especial',
  reviewsLatestNote: 'Las reseñas más recientes con comentario.',
  seeAll: 'Ver todas',
  phoneLabel: 'Teléfono',
  sendWhatsApp: 'Enviar mensaje',
  resultSingular: 'resultado',
  resultPlural: 'resultados',
  tryDifferentSearch: 'Intenta con otro término',
  addedCartSuffix: 'se agregó al carrito',
  popularItems: 'Populares',
  reviewSelectRating: 'Por favor selecciona una calificación.',
  reviewAnonymous: 'Anónimo',
  reviewError: 'Algo salió mal. Intenta de nuevo.',
  reviewHelp: 'Tu reseña nos ayuda a mejorar.',
  reviewAppreciate: `Apreciamos tu opinión sobre`,
  reviewTapStar: 'Toca una estrella para calificar',
  reviewYourName: 'Tu nombre',
  reviewAnonymousPlaceholder: 'Anónimo',
  reviewComments: 'Comentarios (opcional)',
  reviewTellUs: 'Cuéntanos tu experiencia…',
  reviewSubmitting: 'Enviando…',
  reviewSubmit: 'Enviar reseña',
  reviewThankYou: '¡Gracias!',
  reviewThankYouHelp: 'Tu reseña nos ayuda a mejorar.',
  reviewThankYouAppreciate: 'Apreciamos tu opinión sobre',
  reviewGoogleCta: 'Compártela también en Google',
  reviewGoogleHint: 'Ayuda a que más gente encuentre {name}.',
  starLabel1: 'Muy malo',
  starLabel2: 'Malo',
  starLabel3: 'Regular',
  starLabel4: 'Bueno',
  starLabel5: '¡Excelente!',
  installApp: 'Instalar app de',
  installQuickAccess: 'Acceso rápido desde tu pantalla de inicio',
  installClose: 'Cerrar',
  installInstalling: 'Instalando…',
  installAdd: 'Agregar a pantalla de inicio',
  installIosTitle: 'Instala en tu iPhone',
  installIosThen: 'y luego',
  installIosAddToHome: '"Agregar a pantalla de inicio"',
  menuUpdated: 'Menú actualizado',
  menuReload: 'Actualizar',
  paymentReceived: '¡Pago recibido!',
  paymentSuccess: 'Tu pago fue procesado exitosamente.',
  paymentPreparing: 'El restaurante ha recibido tu pedido y lo está preparando.',
  paymentWhatsNext: '¿Qué sigue?',
  paymentRestaurantReceived: 'El restaurante recibió tu pedido',
  paymentEmailConfirmation: 'Si dejaste tu email, recibirás un comprobante',
  paymentRetryView: 'Puedes volver a intentar ver el estado de tu pedido',
  paymentViewStatus: 'Ver estado del pedido',
  orderLoadError: 'No se pudo cargar el pedido',
  orderLoadErrorDesc: 'Hubo un problema al cargar el estado de tu pedido. Por favor intenta de nuevo.',
  tryAgain: 'Intentar de nuevo',
  myOrders: 'Mis pedidos',
  orderHistorySearch: 'Consulta tu historial',
  orderHistoryDesc: 'Ingresa el email que usaste al hacer tu pedido y veremos tus órdenes anteriores.',
  orderInvalidEmail: 'Ingresa un email válido',
  orderConnectionError: 'Error de conexión. Intenta de nuevo.',
  orderHistoryNeedsToken: 'Por seguridad, abre "Mis pedidos" desde el enlace de tu último pedido, en el mismo teléfono donde lo hiciste.',
  orderNotFound: 'Sin pedidos encontrados',
  orderNotFoundDesc: 'No encontramos pedidos con ese email en',
  orderMakeOrder: 'Hacer un pedido',
  orderReordered: '¡Agregado!',
  orderReorder: 'Volver a pedir',
  statusPending: 'Pendiente',
  statusConfirmed: 'Confirmado',
  statusPreparing: 'Preparando',
  statusReady: 'Listo',
  statusDelivered: 'Entregado',
  statusCancelled: 'Cancelado',
  // MenuShell
  browseCategoriesAriaLabel: 'Ver categorías',
  skipToMenu: 'Ir al menú',
  scrollLeftAriaLabel: 'Desplazar izquierda',
  scrollRightAriaLabel: 'Desplazar derecha',
  youreAt: 'Estás en',
  tableWord: 'Mesa',
  installIosTap: 'Toca',
  dismiss: 'Cerrar',
  tryDifferentKeyword: 'Intenta con otra palabra o revisa la ortografía',
  todayLabel: 'Hoy',
  yesterdayLabel: 'Ayer',
  daysAgoLabel: 'Hace {n} días',
  weeksAgoLabel: 'Hace {n} sem',
  seeOnGoogleMaps: 'Ver en Google Maps',
  visitWebsite: 'Visitar el sitio web',
  backToWebsite: 'Volver al sitio web',
  closeSearch: 'Cerrar búsqueda',
  clearSearch: 'Borrar búsqueda',
  searching: 'Buscando…',
  clearFilters: 'Limpiar filtros',
  continueOrderItems: 'Continúa tu pedido ({n} items)',
  ordersPaused: 'Los pedidos están temporalmente pausados',
  changeLanguageAriaLabel: 'Cambiar idioma',
  exploreMenu: 'Explorar Menú',
  jumpToSection: 'Ir a sección',
  itemsUpdatedAlert: 'Algunos productos fueron actualizados — agrégalos nuevamente para elegir las opciones requeridas.',
  // CheckoutPageClient — validation
  validationNameRequired: 'Escribe tu nombre',
  validationNameMinLength: 'Escribe tu nombre completo',
  validationPhoneRequired: 'Agrega un teléfono para que el restaurante pueda llamarte',
  validationPhoneInvalid: 'Revisa el número, parece incompleto',
  validationEmailRequired: 'El email es obligatorio para recibir tu confirmación',
  validationEmailInvalid: 'Revisa el email, parece que tiene un error',
  validationAddressRequired: 'Agrega la dirección de entrega',
  validationErrorPromo: 'No pudimos revisar el código. Intenta de nuevo.',
  validationNamePhoneRequired: 'Agrega tu nombre y teléfono para hacer el pedido',
  validationNameOnlyRequired: 'Agrega tu nombre para hacer el pedido',
  validationEmailRequiredOrder: 'Email requerido para recibir tu confirmación de pedido',
  validationDeliveryAddressRequired: 'Agrega la dirección de entrega para hacer el pedido',
  validationTableRequired: 'Escribe el número de tu mesa para hacer el pedido',
  tableRequiredShort: 'Escribe tu mesa',
  deliveryPickFromList: 'Elegí tu dirección de la lista de sugerencias para confirmar que estás en la zona de entrega.',
  validationDineInOnlyItems: 'Algunos productos solo están disponibles para consumo en el local y no se pueden pedir para recoger ni a domicilio. Quítalos o cambia a "En mesa" para continuar.',
  dineInOnlyBadge: 'Solo en el local',
  // CheckoutPageClient — network errors
  noConnectionRetry: 'Sin conexión. Revisa tu red e inténtalo de nuevo.',
  noConnectionPayment: 'Sin conexión al iniciar el pago. Revisa tu red e inténtalo.',
  openingOrder: 'Abriendo tu pedido…',
  // CheckoutPageClient — notes prefix
  arrivesLabel: 'Llega',
  // CheckoutPageClient — demo/payment step
  securePayment: 'Pago seguro',
  testModeDemo: '🧪 MODO DEMO — Sin cobro real. Datos pre-llenados.',
  orderSummaryLabel: 'Resumen del pedido',
  nameOnCard: 'Nombre en la tarjeta',
  cardFullNamePlaceholder: 'Nombre completo',
  cardInformation: 'Información de tarjeta',
  processingLabel: 'Procesando…',
  payAmountPrefix: 'Pagar',
  backToForm: 'Volver al formulario',
  secureEncryptedPayment: 'Pago seguro y cifrado',
  termsLabel: 'Términos',
  privacyLabel: 'Privacidad',
  // CheckoutPageClient — confirmation
  redirectingToTracking: 'Redirigiendo al seguimiento…',
  estimatedDelivery: 'Entrega estimada',
  readyInApprox: 'Listo en aprox.',
  payWithWompi: 'Pagar con Wompi',
  payWithMercadoPago: 'Pagar con MercadoPago',
  trackOrderLive: 'Seguir mi pedido en vivo',
  shareWithFriends: 'Compartir con amigos',
  shareMoreItems: (n) => `\n  ...y ${n} más`,
  shareTitle: (restaurantName) => `Mi pedido en ${restaurantName}`,
  shareMessage: (restaurantName, itemsList, moreItems, currency, total, orderNumber, menuUrl) =>
    `Acabo de pedir en ${restaurantName}! 🍽️\n\n${itemsList}${moreItems}\n\nTotal: ${currency} $${total}\nPedido #${orderNumber}\n\nMira su menú: ${menuUrl}`,
  hungerModeMsg: 'hambre mode: ON 😤🍽️\nPedí en *{name}* — ¿alguien más quiere algo?\n👇 Pide aquí: {url}',
  // CheckoutPageClient — form header/sections
  payLabel: 'Pagar',
  secureLabel: 'Seguro',
  yourOrderSection: '1 · Tu pedido',
  yourInfoSection: '2 · Tus datos',
  infoSaved: '👋 Datos guardados',
  emailHint: 'Para tu recibo y las novedades de tu pedido.',
  includeUtensils: 'Incluir cubiertos, servilletas y salsas',
  scheduleForLater: 'Programar para después',
  rememberMeLabel: 'Recordar mis datos para la próxima vez',
  marketingOptInLabel: 'Quiero recibir ofertas de {name} por email',
  paymentSection: '3 · Forma de pago',
  // CheckoutPageClient — loyalty
  youHavePoints: 'Tienes {n} puntos',
  ofDiscount: 'de descuento',
  loyaltyApplied: '✓ Aplicado',
  redeemLabel: 'Canjear',
  havePromoCode: '¿Tienes un código de descuento?',
  applyingLabel: 'Aplicando…',
  addTipQuestion: '¿Deseas dejar propina?',
  tipTitleTeam: 'Propina para el equipo',
  tipTitleDriver: 'Propina para tu repartidor',
  tipHintTeam: 'Tu propina es para el equipo de {name} que prepara tu pedido.',
  tipHintDriver: 'Tu propina es para tu repartidor, además de su pago.',
  tipHintTeamFull: 'El 100 % de tu propina es para el equipo de {name} que prepara tu pedido.',
  tipHintDriverFull: 'El 100 % de tu propina es para tu repartidor, además de su pago.',
  tipNone: 'Ninguna',
  tipOther: 'Otra',
  tipCustomLabel: 'Propina personalizada',
  ckYourOrder: 'Tu pedido',
  ckViewDetails: 'Ver detalle',
  ckHideDetails: 'Ocultar detalle',
  ckDeliverTo: 'Entregar en',
  ckAddAddress: 'Agregar dirección',
  ckAddressTitle: 'Dirección de entrega',
  ckAddressMap: 'Mapa con tu dirección',
  ckUseAddress: 'Usar esta dirección',
  ckWhen: 'Cuándo',
  ckAsap: 'Lo antes posible',
  ckReadyIn: 'Listo en ~{n} min',
  ckArrivesIn: 'Llega en ~{n} min',
  ckWhenTitle: '¿Cuándo lo quieres?',
  ckScheduleLater: 'Programar para más tarde',
  ckContact: 'Contacto',
  ckAddContact: 'Agregar nombre y teléfono',
  ckAddName: 'Agregar tu nombre',
  ckContactTitle: 'Tus datos',
  ckNote: 'Nota para la cocina',
  allergyNotice: 'Si tienes una alergia o intolerancia alimentaria, avísanos.',
  allergyNoticeHow: 'Puedes marcarla al hacer tu pedido.',
  ckAllergy: 'Alergias',
  ckAllergyAdd: '¿Alguna alergia? Avísanos',
  ckAllergyTitle: '¿Tienes alguna alergia?',
  ckAllergyOther: 'Otra',
  ckAllergyOtherPlaceholder: 'Ej.: kiwi, mostaza',
  ckAllergyInfo: 'La cocina la verá destacada en tu pedido. Todo se prepara en la misma cocina, así que puede haber trazas. Si tu alergia es grave, llama antes de pedir.',
  ckPromoApplied: 'Aplicado: -{x}',
  ckUtensilsTitle: 'Cubiertos y servilletas',
  ckUtensilsSub: 'También salsas en sobre. Solo van si los pides.',
  ckPayNow: 'Pagar ahora',
  ckPayCash: 'En efectivo',
  ckCashPickup: 'Pagas en efectivo al recoger',
  ckCashDelivery: 'Pagas en efectivo al recibir',
  ckCashDineIn: 'Pagas en efectivo en la mesa',
  ckCashTip: 'Si deseas dejarle propina a tu repartidor, puedes dársela en efectivo al recibir tu pedido.',
  ckRefunds: 'Reembolsos',
  cartCashOnly: 'Solo efectivo · pagas al recibir tu pedido',
  ckCashOnly: 'Este restaurante solo acepta efectivo.',
  ckChangeQuestion: '¿Con cuánto vas a pagar? El repartidor lleva el cambio.',
  ckExact: 'Pago exacto',
  ckPaysWith: 'Paga con',
  ckOnlineHint: 'Tarjeta, Apple Pay o Google Pay. Pago seguro con Stripe.',
  ckContinue: 'Continuar',
  ckAddItems: 'Agregar platos: faltan {x}',
  ckDone: 'Listo',
  ckRemove: 'Quitar',
  ckLegal: '{name} prepara tu pedido.',
  ckPrivacy: 'Privacidad',
  accessibilityLink: 'Accesibilidad',
  ckCall: 'Llamar al restaurante',
  ckTable: 'Mesa {name}',
  ckTableSub: 'Pides desde tu mesa · te lo llevamos ahí',
  ckTableTitle: 'Tu mesa',
  ckLoyalty: 'Puntos de lealtad',
  ckClosedNow: 'Cerrado ahora',
  storeOpensAt: 'Abre a las {time}',
  storeOpensTomorrowAt: 'Abre mañana a las {time}',
  storeOpensDayAt: 'Abre el {day} a las {time}',
  storeScheduleHint: 'Puedes programar tu pedido para más tarde.',
  storePausedTitle: 'Los pedidos en línea están en pausa',
  storeBackAt: 'Vuelve a las {time}',
  ckClosedBanner: '{name} está cerrado ahora. Programa tu pedido para cuando abra.',
  ckScheduleCta: 'Programar pedido',
  ckClosedAtTime: 'El restaurante está cerrado a esa hora. Elige otra.',
  ckUnitLabel: 'Apto, piso o local (opcional)',
  ckUnitPlaceholder: 'Ej.: Apto 4B',
  ckTimeTooSoon: 'Esa hora ya pasó o está muy cerca. Elige una al menos 10 minutos más tarde.',
  ckNeedsNotice: 'Algunos platos se piden con {n} de anticipación. Elige una hora al menos {n} más tarde.',
  ckNoticeDays: '{n} días',
  ckNoticeHours: '{n} horas',
  ckChangeTime: 'Cambiar hora',
  ckPaused: '{name} no está tomando pedidos en este momento. Prueba en un rato.',
  ckPausedCta: 'Pedidos en pausa',
  ckNoPayment: '{name} no está aceptando pedidos en línea en este momento. Prueba más tarde o comunícate con el restaurante.',
  ckNoPaymentCta: 'Pedidos en línea no disponibles',
  ckFixAddress: 'Cambiar dirección',
  ckFixContact: 'Corregir contacto',
  ckPickupAt: 'Recoges en',
  ckReviewItems: 'Revisar pedido',
  ckEditInMenu: 'Editar en el menú',
  ckOptionsChanged: (dishes) => `Cambiaron las opciones de ${dishes}. Toca el plato en tu carrito y vuelve a elegir.`,
  ckDateTime: 'Fecha y hora',
  // CheckoutPageClient — CTA / footer
  retryingLabel: 'Reintentando…',
  retryingBanner: 'Problema de conexión — reintentando automáticamente, no salgas de esta pantalla.',
  completeFormToContinue: 'Completa nombre, teléfono y email para continuar',
  placeOrderAriaLabel: 'Confirmar orden',
  retryLabel: 'Reintentar',
  // CheckoutPageClient — dine_in fields
  tableQuestion: '¿En qué mesa estás?',
  arrivalTimeQuestion: '¿A qué hora planeas llegar?',
  tablePlaceholder: 'Ej: Mesa 4, Terraza, Barra…',
  decreaseQuantity: 'Reducir cantidad',
  increaseQuantity: 'Aumentar cantidad',
  // CheckoutPageClient — totals
  deliveryLabel: 'Envío',
  freeLabel: 'Gratis',
  tipLabel: 'Propina',
  includedLabel: 'incluido',
  pointsLabel: 'Puntos',
  // ReservationWidget
  reserveTable: 'Reservar una mesa',
  reservationSubmitted: '¡Reservación enviada!',
  reservationConfirmDesc: 'Te confirmaremos pronto por teléfono o correo.',
  reservationConnectionError: 'Error de conexión. Intenta de nuevo.',
  labelName: 'Tu nombre *',
  labelNamePlaceholder: 'Nombre completo',
  labelGuests: 'Personas *',
  labelDate: 'Fecha *',
  labelTime: 'Hora *',
  labelTimeSelect: 'Seleccionar',
  labelPhone: 'Teléfono',
  labelEmail: 'Correo electrónico',
  labelNotes: 'Notas especiales (opcional)',
  labelNotesPlaceholder: 'Alergias, ocasiones especiales, preferencia de mesa...',
  reservationSubmitting: 'Enviando...',
  reservationBookTable: 'Reservar mesa',
  // CartPanel — aria-labels
  closeCart: 'Cerrar carrito',
  confirmRemove: 'Confirmar eliminar',
  removeItem: 'Eliminar',
  // CartPanel — undo toast + loyalty banner (mobile UX pass)
  cartItemRemoved: 'Eliminado',
  cartUndo: 'Deshacer',
  loyaltyCartProgress: (points, left) => `${points} pts · ${left} más para canjear`,
  loyaltyCartAvailable: (points) => `Tienes ${points} pts disponibles para canjear en el checkout`,
  // DeliveryMap
  mapDeliveryAddress: 'Dirección de entrega',
  mapRemaining: 'restantes',
  mapCalculating: 'Calculando…',
  mapDriverOnWay: (eta: number) => `Repartidor en camino · ~${eta} min`,
  mapDriverLive: 'Repartidor en camino · ubicación en tiempo real',
  mapOpenInMaps: 'Abrir en Google Maps',
  // ProductCardDesktop / ProductCardMobile — aria-labels & badges
  addToFavorites: 'Agregar a favoritos',
  removeFromFavorites: 'Quitar de favoritos',
  productNew: 'NUEVO',
  popularityTop1: '#1 esta semana',
  popularityOrders: (n: number) => `${n} pedidos`,
  ariaCustomize: (name: string) => `Personalizar ${name}`,
  ariaAdd: (name: string) => `Agregar ${name}`,
  goBack: 'Atrás',
  searchProducts: 'Buscar',
  notFoundTitle: 'Página no encontrada',
  notFoundDesc: 'La página que buscas no existe o fue movida.',
  notFoundGoHome: '← Ir al inicio',
  notFoundViewDemo: 'Ver demo',
  // Sprint 3.2
  forYouTitle: 'Para ti',
  forYouLastOrder: 'Lo que pediste',
  forYouSuggested: 'Te puede gustar',
  repeatLastOrder: 'Pedir lo mismo',
  repeatYourLastOrder: 'Tu último pedido',
  repeatOrderNumber: (n) => `Pedido #${n}`,
  repeatSomeUnavailable: 'Algunos productos ya no están disponibles',
  repeatPriceUpdated: 'Precio actualizado',
  repeatAddItemsToCart: (n) => (n === 1 ? `Agregar 1 producto al carrito` : `Agregar ${n} productos al carrito`),
  repeatNeedsCustomization: 'Elegí opciones en el menú',
  repeatBrowseMenu: 'Ver el menú',
  repeatDontShowAgain: 'No volver a mostrar',
  repeatDismiss: 'Descartar',
  close: 'Cerrar',
};

const en: Translations = {
  open: 'Open',
  closed: 'Closed',
  allCategories: 'All',
  popular: 'Popular',
  addToCart: 'Add',
  variant: 'Variant',
  extras: 'Add-ons',
  specialNotes: 'Special notes',
  specialNotesPlaceholder: 'Special instructions...',
  add: 'Add',
  yourCart: 'Your cart',
  cartEmpty: 'Your cart is empty',
  cartEmptyDesc: 'Browse the menu and add items to get started',
  upsellTitle: 'You might also like',
  total: 'Total',
  totalCharged: 'Total charged',
  subtotal: 'Subtotal',
  discount: 'Discount',
  sendOrder: 'Place order',
  checkout: 'Complete order',
  placeOrder: 'Checkout',
  yourName: 'Your name',
  yourNamePlaceholder: 'What\'s your name?',
  orderNotes: 'Notes',
  orderNotesPlaceholder: 'Special instructions...',
  promoCode: 'Promo code',
  promoCodePlaceholder: 'e.g. WELCOME20',
  apply: 'Apply',
  confirmOrder: 'Confirm order',
  sending: 'Sending...',
  backToCart: 'Back to cart',
  orderSent: 'Order placed!',
  orderSentDesc: 'Your order is on its way to the kitchen',
  payNow: 'Pay now',
  completePaymentTitle: 'Complete your payment',
  completePaymentDesc: 'Your order goes to the kitchen as soon as the payment is confirmed.',
  totalToPay: 'Total to pay',
  redirecting: 'Redirecting...',
  trackOrder: 'Track my order',
  backToMenu: 'Back to menu',
  reviews: 'reviews',
  writeReview: 'Write a review',
  beFirstReview: 'Be the first to leave a review',
  yourNameReview: 'Your name',
  whatDidYouThink: 'How was your experience?',
  send: 'Submit',
  cancel: 'Cancel',
  thankYouReview: 'Thank you for your review!',
  addedToCart: 'Added to cart',
  viewCart: 'View cart',
  items: 'items',
  itemSingular: 'item',
  schedule: 'Hours',
  closedDay: 'Closed',
  noInfoAvailable: 'No additional information available',
  demoInteractive: 'This is an interactive demo.',
  wantThisForYours: 'Want this for your restaurant?',
  createFree: 'Start free',
  poweredBy: 'Powered by',
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
  noProductsYet: 'This menu has no products yet',
  customize: 'Customize',
  filterAll: 'All',
  filterPopular: 'Popular',
  filterWithOptions: 'With options',
  backToTop: 'Back to top',
  searchPlaceholder: 'Search dishes...',
  searchSuggestions: 'Browse categories',
  noResults: 'No results found',
  orderType: 'Order type',
  dineIn: 'Dine in',
  pickup: 'Pickup',
  delivery: 'Delivery',
  deliveryAddress: 'Delivery address',
  deliveryAddressPlaceholder: 'Street, number, apt...',
  paymentMethod: 'Payment method',
  payCash: 'Pay at counter / cash',
  payOnline: 'Pay online',
  yourPhone: 'Your phone',
  yourPhonePlaceholder: 'So the restaurant can reach you',
  yourEmail: 'Your email',
  yourEmailPlaceholder: 'To receive confirmation',
  myOrder: 'My Order',
  edit: 'Edit',
  clearCart: 'Clear cart',
  clearCartConfirm: 'Clear cart? Tap again to confirm.',
  backToMenuShort: 'Back to menu',
  optional: 'optional',
  welcomeTo: 'Welcome to',
  howToReceive: 'How would you like your order?',
  dineInDesc: 'Order from your table',
  pickupDesc: 'Order ahead and pick up',
  deliveryDesc: 'Get it delivered to you',
  reorderLastOrder: 'Reorder last order',
  reorderChooseOptions: 'Choose the options again for: ',
  reorderUnavailable: 'Not available right now: ',
  tapToRemove: 'Tap − again to remove',
  youMayAlsoLike: 'You may also like',
  peopleAlsoOrder: 'People also order',
  freeDelivery: 'Free',
  deliveryIfSelected: 'Delivery (if selected)',
  taxAtCheckout: 'Tax added at checkout',
  deliveryMinimum: 'Minimum order for delivery',
  deliveryMinimumMissing: 'Add',
  maxReached: 'Max reached',
  itemNotesLabel: 'Special instructions',
  itemNotesPlaceholder: 'Any special requests?',
  added: '✓ Added',
  updateItem: 'Update',
  editItem: 'Edit item',
  chooseMore: (n) => `Choose ${n} more`,
  standardChoice: (name) => `Standard: ${name} · tap another to swap`,
  posChange: 'Change',
  posIncludedTitle: 'Included in your plate',
  posAddonsTitle: 'Add-ons',
  posLegacyExtrasRow: 'Extras',
  posAddonsSub: 'Optional · extra charge',
  posFrom: (price) => `from ${price}`,
  posChangeLabel: (question, answer) => `${question}: ${answer}. Change`,
  posLeaveOut: 'Ingredients',
  posLeaveOutNothing: 'As it comes',
  posDoneRemoved: (n) => `Done · ${n} removed`,
  posDoneAdded: (n) => `Done · ${n} added`,
  posMakeDeluxe: 'Make it Deluxe',
  posMakeDeluxeLabel: (price) => `Make it Deluxe, ${price}`,
  optionHoursOnly: (name, hours) => `${name}: ${hours} only`,
  optionSoldOutToday: 'Sold out today',
  optionSoldOutNotice: (name) => `${name} is sold out today`,
  addonSearchPlaceholder: (examples) => `Search ${examples}…`,
  addonSearchLabel: 'Search add-ons',
  addonSearchAbove: (question) => `Already above · ${question}`,
  addonSearchAboveShort: 'Already above in this dish’s options',
  addonSearchOnPlate: 'Added to the dish',
  addonSearchShowAll: (count) => `Show all (${count})`,
  addonSearchMax: (max) => `Up to ${max} — remove one first`,
  addonSearchNoExtras: 'This dish has no extras. Type what you’re looking for.',
  addonSearchGoTo: 'Show',
  addonSearchNone: (query) => `“${query}” isn't on the menu.`,
  addonSearchNoteOnly: (query) => `“${query}” isn't an option on this dish. Ask for it in Special instructions and the kitchen will see it.`,
  addonSearchAdded: (qty) => (qty > 1 ? `Added · ${qty}` : 'Added'),
  addonSearchSeparateDish: (name) => `${name} is a separate dish. Add this one first, then find it on the menu.`,
  addonKindMeats: 'Meats',
  addonKindVeggies: 'Veggies',
  addonKindCheese: 'Cheese',
  addonKindOther: 'More',
  addonTabAddons: 'Add-ons',
  addonTabSides: 'Sides',
  sideKindPotatoes: 'Potatoes',
  sideKindSalads: 'Salads & slaw',
  sideKindBread: 'Bread',
  sidesSeeAll: (n) => `See all sides (${n})`,
  sidesSeeFewer: 'Show fewer sides',
  sidesSeparate: (names) => `Separate items: ${names}`,
  addItems: (n) => `Add ${n} items`,
  addonSearchToNotes: 'Add it to Special instructions',
  addonSearchClear: 'Clear search',
  addonSearchRemove: (name) => `Remove ${name}`,
  servedHours: (hours) => `Served ${hours}`,
  groupDone: 'Done',
  groupRequired: 'Required',
  goesWellWith: 'Goes well with',
  completeYourOrder: 'Complete your order',
  addedToYourOrder: 'Added to your order',
  viewOrder: 'View order',
  openOrderAria: (n) => (n === 0 ? 'Your order, empty' : `Your order, ${n} ${n === 1 ? 'item' : 'items'}`),
  addToOrder: 'Add',
  addonSearchQueued: (name) => `${name} opens after you add this dish`,
  addonSearchQueuedThen: (name) => `Then ${name}`,
  addonSearchUnqueue: 'Remove',
  addonSearchTitle: 'Add anything',
  addonSearchSub: 'Extras for this dish, or anything else from the menu',
  addonSearchExampleDrink: 'a soda',
  addonSearchOnDish: 'On this dish',
  addonSearchToOrder: 'Add to your order',
  addonSearchAddToOrder: 'Add',
  addonSearchPickCancel: 'Close',
  addonSearchPickLoading: 'Loading options…',
  addonSearchPickError: "Couldn't load the options.",
  addonSearchPickRetry: 'Try again',
  addonSearchSentToOrder: (names) => `${names} added to your order`,
  goesWellWithSub: 'Tap + to add it to your order',
  menuSheetTitle: 'Menu',
  searchDishes: (n) => `Search ${n} dishes`,
  menuSections: 'Sections',
  yourOrder: 'Your order',
  soldOut: 'Sold out',
  unavailable: 'Unavailable',
  addedShort: 'Added',
  fromPrice: 'From',
  favoritesTitle: 'Favorites',
  noFavoritesYet: 'No favorites yet',
  noFavoritesHint: 'Tap ♥ on a product to save it',
  noDietMatch: 'No products match this diet',
  viewFullMenu: 'View full menu',
  customersTestimonial: 'What our customers say',
  addressLabel: 'Address',
  getDirections: 'Get directions',
  open24h: 'Open 24 hours',
  infoShort: 'Info',
  everyDay: 'Every day',
  specialHours: 'Holiday hours',
  reviewsLatestNote: 'The most recent reviews with a comment.',
  seeAll: 'See all',
  phoneLabel: 'Phone',
  sendWhatsApp: 'Send message',
  resultSingular: 'result',
  resultPlural: 'results',
  tryDifferentSearch: 'Try a different search term',
  addedCartSuffix: 'added to cart',
  popularItems: 'Popular items',
  reviewSelectRating: 'Please select a rating.',
  reviewAnonymous: 'Anonymous',
  reviewError: 'Something went wrong. Please try again.',
  reviewHelp: 'Your review helps us improve.',
  reviewAppreciate: 'We appreciate your feedback for',
  reviewTapStar: 'Tap a star to rate',
  reviewYourName: 'Your name',
  reviewAnonymousPlaceholder: 'Anonymous',
  reviewComments: 'Comments (optional)',
  reviewTellUs: 'Tell us about your experience…',
  reviewSubmitting: 'Submitting…',
  reviewSubmit: 'Submit review',
  reviewThankYou: 'Thank you!',
  reviewThankYouHelp: 'Your review helps us improve.',
  reviewThankYouAppreciate: 'We appreciate your feedback for',
  reviewGoogleCta: 'Share it on Google too',
  reviewGoogleHint: 'It helps more people find {name}.',
  starLabel1: 'Terrible',
  starLabel2: 'Bad',
  starLabel3: 'OK',
  starLabel4: 'Good',
  starLabel5: 'Excellent!',
  installApp: 'Install',
  installQuickAccess: 'Quick access from your home screen',
  installClose: 'Close',
  installInstalling: 'Installing…',
  installAdd: 'Add to home screen',
  installIosTitle: 'Install on your iPhone',
  installIosThen: 'then',
  installIosAddToHome: '"Add to Home Screen"',
  menuUpdated: 'Menu updated',
  menuReload: 'Reload',
  paymentReceived: 'Payment received!',
  paymentSuccess: 'Your payment was processed successfully.',
  paymentPreparing: 'The restaurant has received your order and is preparing it.',
  paymentWhatsNext: "What's next?",
  paymentRestaurantReceived: 'The restaurant received your order',
  paymentEmailConfirmation: 'If you left your email, you will receive a confirmation',
  paymentRetryView: 'You can retry viewing your order status below',
  paymentViewStatus: 'View order status',
  orderLoadError: 'Could not load your order',
  orderLoadErrorDesc: 'There was a problem loading your order status. Please try again.',
  tryAgain: 'Try again',
  myOrders: 'My orders',
  orderHistorySearch: 'Check your history',
  orderHistoryDesc: 'Enter the email you used when placing your order and we will show your previous orders.',
  orderInvalidEmail: 'Please enter a valid email',
  orderConnectionError: 'Connection error. Please try again.',
  orderHistoryNeedsToken: 'For your privacy, open "My orders" from the link of your latest order, on the same phone you ordered from.',
  orderNotFound: 'No orders found',
  orderNotFoundDesc: 'We could not find orders with that email at',
  orderMakeOrder: 'Place an order',
  orderReordered: 'Added!',
  orderReorder: 'Reorder',
  statusPending: 'Pending',
  statusConfirmed: 'Confirmed',
  statusPreparing: 'Preparing',
  statusReady: 'Ready',
  statusDelivered: 'Delivered',
  statusCancelled: 'Cancelled',
  // MenuShell
  browseCategoriesAriaLabel: 'Browse categories',
  skipToMenu: 'Skip to menu',
  scrollLeftAriaLabel: 'Scroll left',
  scrollRightAriaLabel: 'Scroll right',
  youreAt: `You're at`,
  tableWord: 'Table',
  installIosTap: 'Tap',
  dismiss: 'Dismiss',
  tryDifferentKeyword: 'Try a different keyword or check the spelling',
  todayLabel: 'Today',
  yesterdayLabel: 'Yesterday',
  daysAgoLabel: '{n} days ago',
  weeksAgoLabel: '{n}w ago',
  seeOnGoogleMaps: 'See on Google Maps',
  visitWebsite: 'Visit our website',
  backToWebsite: 'Back to the website',
  closeSearch: 'Close search',
  clearSearch: 'Clear search',
  searching: 'Searching…',
  clearFilters: 'Clear filters',
  continueOrderItems: 'Continue your order ({n} items)',
  ordersPaused: 'Orders are temporarily paused',
  changeLanguageAriaLabel: 'Change language',
  exploreMenu: 'Explore Menu',
  jumpToSection: 'Jump to section',
  itemsUpdatedAlert: 'Some items were updated — please add them again to select the required options.',
  // CheckoutPageClient — validation
  validationNameRequired: 'Enter your name',
  validationNameMinLength: 'Enter your full name',
  validationPhoneRequired: 'Add a phone number so the restaurant can reach you',
  validationPhoneInvalid: 'Check the number, it looks incomplete',
  validationEmailRequired: 'Email is required to receive your confirmation',
  validationEmailInvalid: 'Check the email, it doesn\'t look right',
  validationAddressRequired: 'Add the delivery address',
  validationErrorPromo: 'We couldn\'t check the code. Try again.',
  validationNamePhoneRequired: 'Add your name and phone to place the order',
  validationNameOnlyRequired: 'Add your name to place the order',
  validationEmailRequiredOrder: 'Email required to receive your order confirmation',
  validationDeliveryAddressRequired: 'Add the delivery address to place the order',
  validationTableRequired: 'Add your table number to place the order',
  tableRequiredShort: 'Add your table',
  deliveryPickFromList: 'Pick your address from the suggestions so we can confirm it is in the delivery area.',
  validationDineInOnlyItems: 'Some items are only available for dine-in and cannot be ordered for pickup or delivery. Remove them or switch to "Dine-in" to continue.',
  dineInOnlyBadge: 'Dine-in only',
  // CheckoutPageClient — network errors
  noConnectionRetry: 'No connection. Check your network and try again.',
  noConnectionPayment: 'Could not reach the server to start payment. Check your connection.',
  openingOrder: 'Opening your order…',
  // CheckoutPageClient — notes prefix
  arrivesLabel: 'Arrives',
  // CheckoutPageClient — demo/payment step
  securePayment: 'Secure payment',
  testModeDemo: '🧪 TEST MODE — No real charge. Data pre-filled.',
  orderSummaryLabel: 'Order summary',
  nameOnCard: 'Name on card',
  cardFullNamePlaceholder: 'Full name',
  cardInformation: 'Card information',
  processingLabel: 'Processing…',
  payAmountPrefix: 'Pay',
  backToForm: 'Back to form',
  secureEncryptedPayment: 'Secure encrypted payment',
  termsLabel: 'Terms',
  privacyLabel: 'Privacy',
  // CheckoutPageClient — confirmation
  redirectingToTracking: 'Redirecting to tracking…',
  estimatedDelivery: 'Estimated delivery',
  readyInApprox: 'Ready in approx.',
  payWithWompi: 'Pay with Wompi',
  payWithMercadoPago: 'Pay with MercadoPago',
  trackOrderLive: 'Track my order live',
  shareWithFriends: 'Share with friends',
  shareMoreItems: (n) => `\n  ...and ${n} more`,
  shareTitle: (restaurantName) => `My order at ${restaurantName}`,
  shareMessage: (restaurantName, itemsList, moreItems, currency, total, orderNumber, menuUrl) =>
    `Just ordered from ${restaurantName}! 🍽️\n\n${itemsList}${moreItems}\n\nTotal: ${currency} $${total}\nOrder #${orderNumber}\n\nCheck out their menu: ${menuUrl}`,
  hungerModeMsg: 'hunger mode: ON 😤🍽️\nJust ordered at *{name}* — anyone else want something?\n👇 Order here: {url}',
  // CheckoutPageClient — form header/sections
  payLabel: 'Pay',
  secureLabel: 'Secure',
  yourOrderSection: '1 · Your order',
  yourInfoSection: '2 · Your info',
  infoSaved: '👋 Info saved',
  emailHint: 'For your receipt and order updates.',
  includeUtensils: 'Include utensils, napkins & condiments',
  scheduleForLater: 'Schedule for later',
  rememberMeLabel: 'Remember my info for next time',
  marketingOptInLabel: 'Email me offers from {name}',
  paymentSection: '3 · Payment',
  // CheckoutPageClient — loyalty
  youHavePoints: 'You have {n} points',
  ofDiscount: 'discount',
  loyaltyApplied: '✓ Applied',
  redeemLabel: 'Redeem',
  havePromoCode: 'Have a promo code?',
  applyingLabel: 'Applying…',
  addTipQuestion: 'Add a tip?',
  tipTitleTeam: 'Tip for the team',
  tipTitleDriver: 'Tip for your driver',
  tipHintTeam: 'Your tip goes to the team at {name} that prepares your order.',
  tipHintDriver: 'Your tip goes to your driver, on top of their pay.',
  tipHintTeamFull: '100% of your tip goes to the team at {name} that prepares your order.',
  tipHintDriverFull: '100% of your tip goes to your driver, on top of their pay.',
  tipNone: 'None',
  tipOther: 'Other',
  tipCustomLabel: 'Custom tip',
  ckYourOrder: 'Your order',
  ckViewDetails: 'View details',
  ckHideDetails: 'Hide details',
  ckDeliverTo: 'Deliver to',
  ckAddAddress: 'Add address',
  ckAddressTitle: 'Delivery address',
  ckAddressMap: 'Map showing your address',
  ckUseAddress: 'Use this address',
  ckWhen: 'When',
  ckAsap: 'As soon as possible',
  ckReadyIn: 'Ready in ~{n} min',
  ckArrivesIn: 'Arrives in ~{n} min',
  ckWhenTitle: 'When do you want it?',
  ckScheduleLater: 'Schedule for later',
  ckContact: 'Contact',
  ckAddContact: 'Add name and phone',
  ckAddName: 'Add your name',
  ckContactTitle: 'Your details',
  ckNote: 'Note for the kitchen',
  allergyNotice: 'If you have a food allergy or intolerance, please notify us.',
  allergyNoticeHow: 'You can add it at checkout.',
  ckAllergy: 'Allergies',
  ckAllergyAdd: 'Any food allergies? Let us know',
  ckAllergyTitle: 'Any food allergies?',
  ckAllergyOther: 'Other',
  ckAllergyOtherPlaceholder: 'E.g. kiwi, mustard',
  ckAllergyInfo: 'The kitchen will see it highlighted on your order. Everything is made in one kitchen, so traces are possible. If your allergy is severe, call before you order.',
  ckPromoApplied: 'Applied: -{x}',
  ckUtensilsTitle: 'Utensils & napkins',
  ckUtensilsSub: 'Condiment packets too. Only if you ask.',
  ckPayNow: 'Pay now',
  ckPayCash: 'Cash',
  ckCashPickup: 'Pay cash at pickup',
  ckCashDelivery: 'Pay cash on delivery',
  ckCashDineIn: 'Pay cash at your table',
  ckCashTip: 'If you’d like to tip your driver, you’re welcome to do so in cash when your order arrives.',
  ckRefunds: 'Refunds',
  cartCashOnly: 'Cash only · you pay when you get your order',
  ckCashOnly: 'This restaurant only takes cash.',
  ckChangeQuestion: 'How much will you pay with? The driver brings change.',
  ckExact: 'Exact amount',
  ckPaysWith: 'Pays with',
  ckOnlineHint: 'Card, Apple Pay or Google Pay. Secure payment by Stripe.',
  ckContinue: 'Continue',
  ckAddItems: 'Add items: {x} to go',
  ckDone: 'Done',
  ckRemove: 'Remove',
  ckLegal: '{name} prepares your order.',
  ckPrivacy: 'Privacy',
  accessibilityLink: 'Accessibility',
  ckCall: 'Call the restaurant',
  ckTable: 'Table {name}',
  ckTableSub: 'Ordering from your table · we bring it to you',
  ckTableTitle: 'Your table',
  ckLoyalty: 'Loyalty points',
  ckClosedNow: 'Closed now',
  storeOpensAt: 'Opens at {time}',
  storeOpensTomorrowAt: 'Opens tomorrow at {time}',
  storeOpensDayAt: 'Opens {day} at {time}',
  storeScheduleHint: 'You can schedule an order for later.',
  storePausedTitle: 'Online ordering is paused',
  storeBackAt: 'Back at {time}',
  ckClosedBanner: '{name} is closed right now. Schedule your order for when it opens.',
  ckScheduleCta: 'Schedule order',
  ckClosedAtTime: 'The restaurant is closed at that time. Pick another.',
  ckUnitLabel: 'Apt, suite or floor (optional)',
  ckUnitPlaceholder: 'E.g. Apt 4B',
  ckTimeTooSoon: 'That time has passed or is too soon. Pick one at least 10 minutes from now.',
  ckNeedsNotice: 'Some items must be ordered {n} ahead. Pick a time at least {n} from now.',
  ckNoticeDays: '{n} days',
  ckNoticeHours: '{n} hours',
  ckChangeTime: 'Change time',
  ckPaused: "{name} isn't taking orders right now. Try again shortly.",
  ckPausedCta: 'Orders paused',
  ckNoPayment: "{name} can't take online orders right now. Please try again later or contact the restaurant.",
  ckNoPaymentCta: 'Online ordering unavailable',
  ckFixAddress: 'Change address',
  ckFixContact: 'Edit contact',
  ckPickupAt: 'Pick up at',
  ckReviewItems: 'Review order',
  ckEditInMenu: 'Edit in menu',
  ckOptionsChanged: (dishes) => `The options for ${dishes} changed. Tap the dish in your cart and choose again.`,
  ckDateTime: 'Date & time',
  // CheckoutPageClient — CTA / footer
  retryingLabel: 'Retrying…',
  retryingBanner: 'Connection issue — retrying automatically, please stay on this screen.',
  completeFormToContinue: 'Enter your name, phone and email to continue',
  placeOrderAriaLabel: 'Place order',
  retryLabel: 'Retry',
  // CheckoutPageClient — dine_in fields
  tableQuestion: 'Which table are you at?',
  arrivalTimeQuestion: 'What time do you plan to arrive?',
  tablePlaceholder: 'E.g. Table 4, Patio, Bar…',
  decreaseQuantity: 'Decrease quantity',
  increaseQuantity: 'Increase quantity',
  // CheckoutPageClient — totals
  deliveryLabel: 'Delivery',
  freeLabel: 'Free',
  tipLabel: 'Tip',
  includedLabel: 'included',
  pointsLabel: 'Points',
  // ReservationWidget
  reserveTable: 'Reserve a table',
  reservationSubmitted: 'Reservation submitted!',
  reservationConfirmDesc: "We'll confirm shortly by phone or email.",
  reservationConnectionError: 'Connection error. Please try again.',
  labelName: 'Your name *',
  labelNamePlaceholder: 'Full name',
  labelGuests: 'Guests *',
  labelDate: 'Date *',
  labelTime: 'Time *',
  labelTimeSelect: 'Select',
  labelPhone: 'Phone',
  labelEmail: 'Email',
  labelNotes: 'Special notes (optional)',
  labelNotesPlaceholder: 'Allergies, special occasions, seating preference...',
  reservationSubmitting: 'Submitting...',
  reservationBookTable: 'Book table',
  // CartPanel — aria-labels
  closeCart: 'Close cart',
  confirmRemove: 'Confirm remove',
  removeItem: 'Remove',
  // CartPanel — undo toast + loyalty banner (mobile UX pass)
  cartItemRemoved: 'Removed',
  cartUndo: 'Undo',
  loyaltyCartProgress: (points, left) => `${points} pts · ${left} more to redeem`,
  loyaltyCartAvailable: (points) => `You have ${points} pts available to redeem at checkout`,
  // DeliveryMap
  mapDeliveryAddress: 'Delivery address',
  mapRemaining: 'away',
  mapCalculating: 'Calculating…',
  mapDriverOnWay: (eta: number) => `Driver on the way · ~${eta} min`,
  mapDriverLive: 'Driver on the way · live location',
  mapOpenInMaps: 'Open in Google Maps',
  // ProductCardDesktop / ProductCardMobile — aria-labels & badges
  addToFavorites: 'Add to favorites',
  removeFromFavorites: 'Remove from favorites',
  productNew: 'NEW',
  popularityTop1: '#1 this week',
  popularityOrders: (n: number) => `${n} orders`,
  ariaCustomize: (name: string) => `Customize ${name}`,
  ariaAdd: (name: string) => `Add ${name}`,
  goBack: 'Back',
  searchProducts: 'Search',
  notFoundTitle: 'Page not found',
  notFoundDesc: 'The page you are looking for does not exist or has been moved.',
  notFoundGoHome: '← Go home',
  notFoundViewDemo: 'View demo',
  // Sprint 3.2
  forYouTitle: 'For you',
  forYouLastOrder: 'What you ordered',
  forYouSuggested: 'You might like',
  repeatLastOrder: 'Repeat last order',
  repeatYourLastOrder: 'Your last order',
  repeatOrderNumber: (n) => `Order #${n}`,
  repeatSomeUnavailable: 'Some items are no longer available',
  repeatPriceUpdated: 'Price updated',
  repeatAddItemsToCart: (n) => (n === 1 ? `Add 1 item to cart` : `Add ${n} items to cart`),
  repeatNeedsCustomization: 'Choose options on the menu',
  repeatBrowseMenu: 'Browse the menu',
  repeatDontShowAgain: "Don't show this again",
  repeatDismiss: 'Dismiss',
  close: 'Close',
};

const translations: Record<string, Translations> = { es, en };

export function getTranslations(locale: Locale): Translations {
  return translations[locale] ?? translations.es;
}
