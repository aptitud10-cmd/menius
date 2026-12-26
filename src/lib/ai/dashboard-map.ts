/**
 * Mapa del dashboard para el asistente de IA.
 *
 * PROBLEMA QUE RESUELVE: la guía del dashboard vivía como ~120 líneas de prosa
 * dentro del system prompt, mantenidas a mano. Nadie las actualizaba al agregar
 * una feature, así que el asistente terminó describiendo un producto que no
 * existía: ofrecía campañas de SMS (MENIUS no tiene SMS), automations de
 * cumpleaños y un botón para activarlas que nunca existió. Al mismo tiempo
 * ignoraba secciones reales —sucursales, media, business, ai-insights— porque
 * se agregaron después de escribir el prompt.
 *
 * CÓMO LO RESUELVE: la ruta es la fuente de verdad. Cada entrada de aquí se
 * corresponde con una carpeta real bajo src/app/(dashboard)/app, y el test
 * `dashboard-map.test.ts` recorre el filesystem y falla si aparece una ruta sin
 * describir o una entrada que apunta a una ruta que ya no existe.
 *
 * O sea: no evita que alguien escriba una descripción incorrecta, pero sí que
 * el mapa se desincronice en silencio, que es lo que pasó.
 *
 * AL AGREGAR UNA SECCIÓN NUEVA AL DASHBOARD: el test va a fallar hasta que la
 * agregues acá. Describí solo lo que la pantalla hace de verdad — el asistente
 * repite esto textualmente a un cliente que paga.
 *
 * AL AGREGAR UNA FUNCIÓN DENTRO DE UNA SECCIÓN QUE YA EXISTE (una tarjeta, un
 * botón, un ajuste del Counter): el test NO lo detecta. Agregala en `details`
 * de su sección, en el MISMO commit (regla 12 de CLAUDE.md). Así se escapó el
 * PIN del panel (2026-12-22): el dueño lo olvidó y el chat no sabía dónde se
 * cambia. Lo transversal (ciclo del pedido, correos, apps) va en
 * `product-guide.ts`.
 *
 * Etiquetas: "Español / English", copiadas del UI real.
 */

export interface DashboardSection {
  /** Ruta relativa bajo /app. '' es el home del dashboard. */
  path: string;
  /** Nombre como aparece en la navegación ("Español / English"). */
  label: string;
  /** Qué se puede hacer ahí. Sin adornos: el modelo lo repite tal cual. */
  what: string;
  /** Funciones concretas de la pantalla, con sus etiquetas reales. */
  details?: string[];
  /** Plan mínimo, cuando la sección está gateada. */
  plan?: "starter" | "pro" | "business";
  /** Rutas hijas que no merecen entrada propia en la guía. */
  covers?: string[];
}

export const DASHBOARD_SECTIONS: DashboardSection[] = [
  {
    path: "",
    label: "Inicio / Home",
    what: "Stats of the day, recent orders, pending-order and low-stock alerts (they link to Inventory), the onboarding checklist and the \"Compartir / Share\" button to share the menu link.",
    details: [
      "\"Meta del día / Daily goal\": a sales goal for the day. It is saved in that browser only, not in the account.",
      "\"Salud del restaurante / Restaurant health\": a score with tips on what to complete.",
      "Empty store: \"Cargar menú de ejemplo / Load sample menu\" or \"Agregar manualmente / Add manually\".",
    ],
  },
  {
    path: "menu/products",
    label: "Menú > Productos / Menu > Products",
    what: "Create and edit dishes, their photos and their options.",
    details: [
      "Top bar: \"Nuevo producto / New product\"; \"Fotos / Photos\" (bulk upload, each photo is matched to its dish by file name); \"Fotos con IA / AI Photos\" (generates photos for dishes that have none); \"Importar menu con IA / Import menu with AI\" (a photo of a printed menu creates categories and dishes; images only, not PDF; Pro; up to 10 per hour).",
      "List: click the price to edit it, \"Marcar agotado / Mark out of stock\", hide/show, \"Duplicar / Duplicate\" (the copy starts hidden), move up/down/to top/to bottom, filters.",
      "Dish editor, price: \"Precio de venta / Sale price\", \"Costo del producto (opcional) / Cost price (optional)\" (shows the margin), \"Precio anterior / Compare-at price\" (shown crossed out).",
      "Dish editor, status: \"Visible en menú / Visible in menu\", \"En stock / In stock\", \"Destacado / Featured\", \"Nuevo / New\", \"Solo en el local (dine-in) / Dine-in only\".",
      "Dish editor, other: \"Tiempo de preparación (min) / Prep time (min)\" (suggests the ready time when accepting in the Counter); \"Solo en un horario / Only at certain hours\" (outside those hours the dish shows greyed out and cannot be ordered); \"Mostrar sin foto en el menú / List without a photo\" (compact row); \"Estación KDS / KDS Station\" (only if kitchen stations exist); \"Vendé más — sugerencias del producto / Boost sales — suggested pairings\"; \"Vista previa / Preview\" of what the customer sees.",
      "Photo: upload, \"Generar con IA / Generate with AI\" (Pro, up to 30 per day), \"De galería / From gallery\", \"Desde URL / From URL\", and \"Definir como referencia / Set as reference\" (fixes the photo style for the whole category).",
      "Dietary tags: vegetarian, vegan, gluten-free, dairy-free, spicy, contains nuts, keto, organic, halal, kosher. There is no separate allergy field.",
      "\"Grupos de opciones / Options & extras\": single or multiple choice, required, min and max; \"Viene incluido por defecto / Comes included by default\"; a cost per option (for margin); \"Mostrar solo si el cliente elige / Only show if the customer picks\" (the group appears only after a given option is chosen); \"Solo disponible en un horario / Only available at certain hours\" per option; \"Cómo sale en el ticket / How it prints on the ticket\"; \"Estilo de vista / Display style\" (list or grid); \"Copiar de otro plato / Copy from another item\" and \"Añadir existente / Add existing\" (linked groups show \"Compartido / Shared\" and change everywhere at once); translations per option.",
      "Swap + extra: when a dish asks to swap something it comes with and \"Cómo sale en el ticket / How it prints on the ticket\" says \"{option} instead of Pepper Jack cheese\", the paid add-on follows the choice by itself. If the customer picks American, \"Add cheese\" shows \"Extra American\" and the cart and ticket say \"American instead of Pepper Jack cheese\" and \"Add Extra American cheese inside\". Nothing to set up. If \"Extra\" does not follow the choice, check that the swap question has \"instead of\" in that ticket text and that both options have the same name.",
    ],
    covers: ["menu/products/new", "menu/products/[id]"],
  },
  {
    path: "menu/categories",
    label: "Menú > Categorías / Menu > Categories",
    what: "Create, rename, reorder (drag) and hide categories. Hiding a category hides all its dishes.",
    details: [
      "\"Disponibilidad por horario (opcional) / Available hours (optional)\": e.g. breakfast only.",
      "\"Cocina / Mostrador\" (Kitchen / Counter) switch: categories set to Counter (e.g. drinks) do not show on the kitchen screen.",
      "\"Auto / Grilla / Lista\" (Auto / Grid / List): how the category looks on the phone.",
    ],
  },
  {
    path: "menu/inventory",
    label: "Menú > Inventario / Menu > Inventory",
    what: "Stock per dish: columns \"Track\", \"Quantity\", \"Alert at\" and \"Available\", with totals of tracked, low-stock and sold-out dishes. Stock goes down with each order; at zero the dish shows 'Sold out' and stays visible. Raising the quantity from zero makes it available again.",
  },
  {
    path: "media",
    label: "Galería / Gallery",
    what: "Images already uploaded, reusable across dishes: upload (up to 4.5 MB), search, copy URL, download. A photo in use (\"En uso / In use\") cannot be deleted.",
  },
  {
    path: "orders",
    label: "Órdenes / Orders",
    what: "All orders in \"Kanban\" or \"Historial / History\" view, with Today/Week/Month and order-type filters, search, \"Avanzar estado / Advance status\", cancel, print and a \"CSV\" export (hidden on phones). \"Modo Tablet / Tablet Mode\" opens the kitchen screen.",
    details: [
      "A paid order cannot be cancelled or refunded here: that is done from the Counter (see REFUNDS).",
    ],
  },
  {
    path: "counter",
    label: "Counter",
    what: "The order screen for the counter tablet, plus this page in the dashboard to set it up. The Counter rings until someone accepts or rejects each online order. It does not take walk-in or phone orders: there is no way to create an order from it.",
    details: [
      "This dashboard page: \"Abrir Counter\" (opens /counter in another tab), \"Modo tablet (pantalla completa)\", \"Descargar en Google Play\" (MENIUS Counter app, Android 9+), \"Conectar una tablet (Counter o Cocina) / Connect a tablet (Counter or Kitchen)\", the \"Tablets conectadas\" list with \"Desconectar\" (tap twice), and the \"PIN del panel / Panel PIN\" card (see OWNER PIN).",
      "Food allergies: every online menu shows \"If you have a food allergy or intolerance, please notify us.\" (New York law asks for it; it cannot be turned off). At checkout the customer taps \"Alergias / Allergies\" and picks from 9 common allergens or types another. It arrives at the start of the order note: solid red block in the Counter and the Kitchen screen, black \"ALLERGY\" band on the printed ticket. MENIUS only passes the message on: the kitchen decides if it can make the dish safely, and should call the customer if it cannot. If the customer forgot to mark it, they should call the restaurant right away.",
      "Accept: \"Aceptar · N min\" / \"Rechazar\" (Accept / Reject); ready-time choices 5, 10, 15, 20, 30 or 45 min. With several new orders: \"Viendo 1 de N\" and \"Ver todos\". On the card, \"Menos tiempo\" / \"Más tiempo\" (−/+) change the ready time. When the time is up it asks \"¿Ya está listo?\" with \"Sí, listo\" and \"+5 min\"; it never marks an order ready by itself.",
      "Auto-accept: Ajustes (gear) → \"Pedidos en esta tablet\" → \"Aceptar pedidos solos / Auto-accept orders\": accepts after 30 s with the suggested time, only while that Counter is open. Saved per tablet: turn it on in one tablet only.",
      "Store status: tap the pill at the top (\"Recibiendo pedidos\" / \"Abierto hasta las…\") → \"Ocupado: sumar tiempo a cada pedido\" (Busy: +10, +15, +20 or +30 min, lasts 1 hour and turns off by itself) or \"Pausar pedidos nuevos\" (30 min, 1 hour, 2 hours or \"Hasta mañana\"). \"Reanudar pedidos / Resume orders\" removes a pause.",
      "Sold out: top bar \"Menú / Menu\" → dish → \"Se acabó / Mark sold out\" → \"Hasta mañana\" (comes back by itself at the start of the next business day) or \"Hasta que lo vuelva a poner\" (stays off). \"Volver a poner\" / \"Volver a poner todo\" bring dishes back; there is a \"Agotados\" filter, a search box and \"Deshacer\" (undo). No PIN needed.",
      "Change a price: \"Menú\" → pencil on the dish → \"Cambiar precios / Change prices\". On a linked tablet it asks for the owner PIN. A change of more than ±50% asks to confirm twice. The online menu updates right away.",
      "\"Hoy / Today\" tab (only if the store has specials or soups loaded): \"Poner especial\", \"Poner sopa\", \"Cambiar\", \"Se acabó\", \"Igual que ayer\" — up to 5 specials and 4 soups; everything resets at the start of the next business day. Putting or removing them needs no PIN; creating or editing the library (\"Nuevo especial\", \"Nueva sopa\") needs the owner PIN.",
      "Missing dish: in the new-order alert \"Falta un plato… / Item missing…\", or in an open order \"Quitar… / Remove…\" → choose how many (starts at 1; raise it with +) → \"Quitar del pedido\". The total goes down, a Stripe payment is refunded for that part only, the customer is told by email and on the tracking page, and the dish prints crossed out in the kitchen. Option \"Marcar agotado hasta mañana\". If it is the only dish, the order has to be cancelled instead.",
      "Refunds and paid cancellations: open order → \"Más / More\" → \"Cancelar y devolver $X\", \"Devolver una parte\", or \"Reembolsar / Refund\" once delivered (see REFUNDS).",
      "\"Editar productos\" (inside \"Más\"): add or remove dishes in an open order; the total is recalculated.",
      "Drivers: order → \"Asignar repartidor\"; statuses \"Esperando que X acepte\", \"X aceptó\", \"X no puede llevarlo · asigna otro\". Ajustes → \"Repartidores\" → \"Agregar repartidor\" / \"Vincular teléfono\" (owner PIN on a tablet; deleting a driver is only done in the dashboard). \"Mapa\" button while drivers are out; bands for emergencies and cash handed in (\"Confirmar / Otra cifra\").",
      "Customer labels on each order: \"Cliente nuevo / New customer\" or \"Repite · N pedidos / Returning · N orders\" with the last visit, and \"Ojo: su último pedido…\" for flagged customers (see PROBLEM CUSTOMERS).",
      "Tabs: new orders, \"Programados\" (scheduled orders; appears only if there are any, they move to new orders 30 min before their time) and \"Historial\" (today, yesterday and 5 more days, with an orders and sales summary). Filter \"Todos\" / \"Necesita atención\".",
      "Ajustes → \"Sonido y colores / Sound & colors\": 4 ring sounds (Firma MENIUS, Aurora, Classic Diner, Cristal), light or dark screen, \"Volumen de las alertas\" (0–100), \"Pasar a sonido urgente después de\" 15/30/45/60 s, and alerts for \"Listo en cocina\" and \"Cancelado o error\". It applies to all tablets of the restaurant. From the owner's own session only: \"Permitir a las tablets cambiar sonido y colores\" and \"Enviar pedido de prueba\" (test order).",
      "Ajustes → \"Impresora\": in the Android app it opens the printer screen (Bluetooth or \"Red / Ethernet (IP)\", \"Elegir impresora emparejada\" — pair it first in Android Bluetooth settings —, paper 58 or 80 mm, \"Imprimir prueba\"). In a browser it opens the browser print settings. Reprint: order → \"Imprimir\".",
      "Ajustes → \"Ajustes de la tablet\" (Android app 1.0.12 or newer, owner PIN, closes after 5 min): internet, volume (\"Subir al 100%\", \"Probar\"), battery (\"Sin restricciones\"), notifications, Bluetooth, screen, date and time. Anything wrong shows in orange with an \"Arreglar\" button, and a dot appears on the gear.",
      "Ajustes → \"Idioma de la pantalla\" (English or Español): only for that tablet; tickets and customer messages keep the store's language. Ajustes → \"Ayuda y soporte\": WhatsApp QR and number, and email of MENIUS support (support is WhatsApp or email, no phone calls). There is no \"Abrir WhatsApp\" button or email link on purpose, on any device (they would take the staff out of the Counter while orders ring): scan the QR with your own phone, or copy the number or email.",
      "Ajustes → \"Esta tablet\" → \"Desconectar esta tablet\" (inside the app, tap twice).",
      "Screen warnings: \"Sonido apagado — toca aquí…\" (the browser blocked sound until someone taps the screen) and \"La pantalla se puede apagar sola…\" → \"Dejarla prendida\". Offline: \"Sin conexión a internet…\" — orders appear as soon as the WiFi is back.",
    ],
    covers: ["counter/tablet"],
  },
  {
    path: "kds",
    label: "Cocina (KDS) / Kitchen (KDS)",
    what: "Entry page for the kitchen screen: \"Abrir pantalla de cocina / Open kitchen screen\" (in a browser, needs login), or the MENIUS Kitchen Android app (\"Descargar en Google Play / Get it on Google Play\", published on Google Play) linked with a 6-character code or QR via \"Vincular tablet de cocina / Connect a kitchen tablet\"; each tablet picks its station. \"Tablets conectadas\" with \"Desconectar\". The kitchen screen only shows orders already accepted in the Counter, and not categories set to \"Mostrador\".",
    plan: "pro",
  },
  {
    path: "tables",
    label: "Mesas & QRs / Tables & QRs",
    what: "Create tables and get a QR per table (download, print, \"Imprimir todas\", share). Each QR opens the ordering page for that table. \"QR General — Pickup & Delivery\" is for social media and flyers. Renaming a table warns that an already printed QR must be reprinted. The number of tables depends on the plan.",
  },
  {
    path: "reservations",
    label: "Reservaciones / Reservations",
    what: "Table reservations. They come OFF: turn them on with the \"Ajustes / Settings\" button on this page → \"Activar reservaciones / Enable reservations\", with days, first and last time, slot interval and max party size. Customers then book from the public menu.",
    details: [
      "Each reservation starts pending: \"Confirmar\" (sends the confirmation email to the customer), \"Rechazar\", \"No asistió / No-show\", and \"Enviar recordatorio por correo\". List and calendar views.",
      "A reservation still pending 2 hours after its time is cancelled automatically.",
      "Reservations cannot be created by hand from the dashboard.",
    ],
    plan: "starter",
  },
  {
    path: "customers",
    label: "Clientes / Customers",
    what: "Customer list built automatically from orders: sort by last order, most spent, most orders or name; filter by tag; each profile has its order history, total spent, \"Notas internas\" and \"Etiquetas\" (comma-separated). \"CSV\" button to export. Marketing consent is read-only (the customer gives it at checkout).",
    details: [
      "Flagged problem customers (marked from the Counter) show here with \"Quitar marca\" to remove the flag.",
      "There are no segments on this screen; audience segments live in Marketing > Email.",
    ],
    plan: "starter",
  },
  {
    path: "loyalty",
    label: "Lealtad / Loyalty",
    what: "Points program: \"Puntos por peso gastado\", \"Mínimo para canjear\", \"Valor por punto\", \"Puntos de bienvenida\", and a \"Programa de referidos\" (bonus for who refers and for the referred). Tabs for members and top customers, with manual +/− point adjustments with a note. Customers redeem points as a discount at checkout.",
    plan: "pro",
  },
  {
    path: "promotions",
    label: "Promociones / Promotions",
    what: "Discount coupons: percentage or fixed amount, with a code, usage cap, expiry date and minimum order.",
    plan: "pro",
  },
  {
    path: "marketing",
    label: "Marketing",
    what: "Tabs \"Email\", \"Redes Sociales / Social Media\" (AI generator for social posts) and \"Automatizaciones / Automations\".",
    details: [
      "Email campaign audiences: all, VIP (5+ orders), inactive (30 days without ordering), recent (ordered in the last 7 days), big spenders (top 20% by spend). Campaigns only reach customers who ticked \"Quiero recibir ofertas\"; up to 5 campaigns per hour and 500 recipients each.",
      "Automations: \"¿Repetimos? / Order again?\", \"Lo de siempre / The usual\", \"Te extrañamos / We miss you\". Each has its own switch, comes OFF by default, has a preview and a test send, and only goes to customers who accepted offers. They need the restaurant address and Notifications turned on.",
    ],
    plan: "pro",
  },
  {
    path: "reviews",
    label: "Reseñas / Reviews",
    what: "Ratings and comments left by diners: hide or show each one, and reply (an AI draft is offered; max 500 characters).",
    plan: "pro",
  },
  {
    path: "analytics",
    label: "Analytics",
    what: "Sales for 7, 14 or 30 days or a custom range, compared with the previous period; best-selling dishes and peak hours; \"Exportar CSV\" and \"Reporte PDF (imprimir)\".",
    details: [
      "\"Tu tienda online\": visit funnel, where visitors come from, new vs returning customers, and dishes that get many views but few orders.",
      "Also: commissions saved vs Uber Eats/DoorDash, lost sales, time to 'Ready', reviews, best and worst day.",
    ],
    plan: "starter",
  },
  {
    path: "business",
    label: "Mi Negocio / My Business",
    what: "Overview of today for each location the owner has: revenue, orders and active orders, with a button to switch between locations. There are no costs or margins here. Adding another location requires the legacy Business plan.",
  },
  {
    path: "ai-insights",
    label: "AI Insights",
    what: "\"AI Menu Optimizer\": \"Comenzar análisis / Start analysis\" reads the last 30 days and returns hidden gems, dead weight, price opportunities, missing photos, low margin and upsell gaps.",
    plan: "pro",
  },
  {
    path: "branches",
    label: "Sucursales / Branches",
    what: "Manage multiple locations under one account and switch between them.",
    plan: "business",
  },
  {
    path: "staff",
    label: "Repartidores / Drivers",
    what: "Delivery drivers: add them, turn them on or off, delete them, and link each one's driver app with \"Vincular app\" (the driver opens the MENIUS Repartidor / MENIUS Driver app and gives the owner its 6-character code). Team accounts (separate logins for employees) do not exist yet: the page shows them as 'coming soon'. The dashboard has a single owner account; the Counter tablet connects with a code, no account needed.",
    details: [
      "\"Propinas de tus repartidores / Your drivers' tips\": tips per driver for last week, this week or other dates (up to 93 days), with \"Descargar CSV\". It is a record, not a debt.",
      "Customer's live map (order tracking page, delivery orders): once the driver slides out in the driver app, the customer sees the driver's dot moving, the green line already travelled and the minutes left, recalculated from the real position. Phones that cannot draw the 3D map (some iPhones) get a simpler map that still shows the driver moving. Only if no map loads at all (no signal) does it show a fixed Google map of the address, without the \"LIVE GPS\" tag. If the customer says the dot does not move: the driver's phone needs internet and location turned on for the driver app (it keeps sending in the background while the trip notification shows); the dot updates every few seconds while it has signal.",
    ],
    plan: "pro",
  },
  {
    path: "settings",
    label: "Configuración / Settings",
    what: "ONE long page of cards, no tabs. Cards in order: \"Icono / Favicon\", \"Color de tu tienda / Store color\", \"Color del restaurante / Restaurant color\" (tracking page and emails), \"Banner del menú / Menu banner\", \"Enlace público del menú / Public menu link\", \"Dominio personalizado / Custom domain\" (Pro), \"Ocultar 'Powered by MENIUS'\" (Pro), \"Información básica / Basic information\", \"Regional\", \"Impuestos / Taxes\", \"Propinas / Tips\", \"Idiomas adicionales / Additional languages\", \"Tipos de orden / Order types\", \"Métodos de pago / Payment methods\", \"Horario de operación / Operating hours\", \"Notificaciones / Notifications\", \"Configuración de impresoras (este dispositivo) / Printer Settings (this device)\", \"Display de Cocina / Kitchen Display\" (kitchen stations), \"Instala MENIUS como App\", \"Widget embebible / Embeddable Widget\", and only where they apply: Mercado Pago (Latin America) and \"Facturación CFDI\" (MXN).",
    details: [
      "\"Regional\": country and currency; they lock once Stripe is active.",
      "\"Impuestos\": rate by country, US state and city; \"Incluido en el precio\" or \"Añadido sobre el subtotal\".",
      "\"Tipos de orden\": dine-in, pickup, delivery; estimated delivery time, delivery fee, \"Pedido mínimo (domicilio)\" and delivery radius (the radius only works if the address has coordinates).",
      "\"Métodos de pago\": cash, and card through Stripe Connect (or Wompi in Colombia, with its three keys and the events URL). The Stripe box shows its live status, \"Lo que pide Stripe\", \"Continuar en Stripe\" and \"Abrir mi panel de Stripe\"; it links to the guide /app/settings/stripe-guide.",
      "\"Horario de operación\": hours per day, hours past midnight, 24-hour button, and \"Feriados y días especiales / Holidays and special days\" (closed, other hours or 24 h; they override the weekly hours).",
      "\"Notificaciones\": the on/off switch and the owner's email for alerts. Turning it OFF also stops the emails to customers (receipt, ready, cancelled), the marketing automations and the tablet-offline alert. Orders still arrive in the Counter, Orders and the kitchen either way. It also stops the phone alerts to customers who ordered from the MENIUS app: one per step (accepted with the ready time if one was set, ready, on the way, at the door, picked up/delivered, cancelled), with the short order number in bold (\"Order #010 is ready for pickup\") — the same number the Counter, kitchen ticket and driver show, so the customer just shows it at the counter. \"Ready\" and \"At your door\" play a stronger sound and break through Focus mode on iPhone. When the driver slides \"Estoy afuera / I'm outside\", the customer's phone plays a 28-second doorbell (the longest iPhone allows) and, if the customer doesn't respond, rings again about every minute up to 4 more times while the driver is still at the door. It stops as soon as the customer opens the tracking page or taps \"Ya voy / Coming\" on the alert, when the order is delivered, or when the driver marks a problem. If the customer still doesn't answer, the driver calls them as usual. If a customer says alerts don't arrive: \"Notificaciones\" must be ON, the customer must allow notifications when the app asks after ordering, and on iPhone silent mode mutes the sound (the alert still shows).",
      "\"Llamada si un pedido no se acepta / Phone call if an order isn't accepted\" (inside \"Notificaciones\", only if MENIUS has phone calls set up): switch \"Activada / Desactivada\" + \"Teléfono para alertas / Alert phone number\" (US or Canada only). MENIUS calls that phone with a recorded message in the language picked in \"Idioma de la llamada / Call language\" (Español or English, right below the phone; it starts in the panel's language and is independent of the menu language) at 3 minutes and again at 6 if an order is still waiting to be accepted (at 10 it is cancelled), and once if the Counter tablet goes offline while the store is open. Max 20 calls a day. Below the box is the permission text: by turning the call on and saving, the owner authorizes these automated recorded calls to that number (not marketing) and confirms it is theirs or its owner agrees; MENIUS keeps a record of it, and turning the switch off stops the calls. \"Llamar para probar / Test call\" rings the SAVED number right away (save first; max 3 per hour). The box shows the number the call comes from: save it as \"MENIUS Alerts\" so staff recognize it. Only the owner changes it from their phone or computer, not from the shared tablet. If it doesn't ring: check the switch is on, the number has 10 digits and was saved, \"Notificaciones\" is on, and try \"Llamar para probar\"; if the test call fails too, contact MENIUS support.",
      "\"Configuración de impresoras (este dispositivo)\": browser print dialogs on that device only. Star CloudPRNT printers are a separate page (Printers).",
      "\"Falta tu aceptación / Your acceptance is needed\": a strip at the top of every panel page asking the owner to read and accept the MENIUS Terms and Privacy Policy for this restaurant. It shows until they tap \"Acepto / I accept\", once per restaurant or branch, and again only if those texts change. New restaurants accept when they are created, so they don't see it. It blocks nothing: the store, orders and panel keep working. It never shows on the shared tablet (only the owner accepts, from their phone or computer). MENIUS keeps the version, date and IP address. If it says it couldn't save, try again; if it says the text changed, reload the page.",
      "Data & Privacy (/app/settings/data): \"Download my data (JSON)\" and \"Delete account\" (type ELIMINAR, or DELETE if the panel is in English, to confirm). Deleting the account cancels the subscription and erases right away ALL restaurants and branches of that owner: menus, menu photos, delivery photos, orders, customers and printers. It cannot be undone, so suggest downloading the data first. There is no button to delete only one branch: for that, contact MENIUS support. If it says the subscription couldn't be cancelled, nothing was deleted: try again in a few minutes or contact MENIUS support. API Keys (/app/settings/api-keys) only exists on the legacy Business plan.",
    ],
    covers: ["settings/api-keys", "settings/data"],
  },
  {
    path: "settings/printers",
    label: "Impresoras / Printers",
    what: "Star CloudPRNT receipt printers only (they print by themselves, no browser open): add the printer, copy its one-time server URL into it, choose when tickets print (when an order is created or when it is accepted), copies and order types, see its status (online, offline, out of paper, cover open) and \"Print test\". Bluetooth/IP printers on the tablet are set up in the Counter app → Ajustes → \"Impresora\".",
  },
  {
    path: "settings/stripe-guide",
    label: "Cómo conectar Stripe / How to connect Stripe",
    what: "Step-by-step guide (reached from the Stripe box in Settings > Payment methods) to connect the restaurant's own Stripe account for online card payments: create or link the account, recognizable card statement name (descriptor), and fraud rules (Radar: CVC and postal code). Card payments go straight to the restaurant's Stripe; MENIUS charges 0% per order.",
  },
  {
    path: "billing",
    label: "Facturación / Billing",
    what: "Current plan and receipts (\"Ver recibo / Descargar PDF\"). \"Gestionar suscripción / Manage subscription\" opens the Stripe portal to change the card, change the interval or cancel.",
  },
];

/**
 * Rutas que existen pero no van en la guía: son estados del sistema, no
 * secciones que el dueño navegue por su cuenta. El test las conoce y no las
 * exige.
 */
export const NON_GUIDE_ROUTES = [
  "subscription-expired",
  "verify-email",
];

/**
 * Etiqueta de plan que ve el modelo. Desde 2026-11 el único plan pago a la venta
 * es Pro: 'starter' y 'pro' siguen siendo IDs internos de gate, pero al cliente
 * se le dice "Pro". 'business' (sucursales) ya no se vende.
 */
function planLabel(plan: NonNullable<DashboardSection["plan"]>): string {
  if (plan === "business") return " (not included in Pro — legacy Business accounts only, not for sale)";
  return " (Pro)";
}

/** Renderiza el mapa como el bloque de texto que se inyecta en el system prompt. */
export function renderDashboardGuide(): string {
  return DASHBOARD_SECTIONS.map((s) => {
    const url = s.path ? `/app/${s.path}` : "/app";
    const plan = s.plan ? planLabel(s.plan) : "";
    const head = `- **${s.label}**${plan} — ${url}: ${s.what}`;
    if (!s.details?.length) return head;
    return [head, ...s.details.map((d) => `    · ${d}`)].join("\n");
  }).join("\n");
}
