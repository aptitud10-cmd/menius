/**
 * Guía transversal del producto para el asistente de IA: lo que el dueño
 * pregunta aunque no viva en una sola pantalla (PIN, ciclo del pedido,
 * reembolsos, correos, apps, impresión).
 *
 * Lo que vive en una pantalla va en `dashboard-map.ts`. Esto lo complementa.
 *
 * REGLA (CLAUDE.md, regla 12): toda función o cambio que vea el dueño o el
 * personal se describe aquí o en el mapa EN EL MISMO COMMIT. Si cambia un
 * tiempo, un límite o una etiqueta, se cambia aquí también: el asistente lo
 * repite tal cual a un cliente que paga.
 *
 * Fuentes (verificar contra ellas al editar):
 * - PIN: src/components/device/PanelPinCard.tsx, src/app/api/devices/pin/route.ts
 * - Tiempos: src/lib/orders/order-timeouts.ts, src/app/api/cron/order-timeouts/route.ts
 * - Reembolsos: src/lib/payments/refund-guard.ts, RefundFlows del Counter
 * - Correos: src/lib/notifications/*
 */

export interface GuideTopic {
  title: string;
  lines: string[];
}

export const PRODUCT_TOPICS: GuideTopic[] = [
  {
    title: "OWNER PIN (Counter tablet)",
    lines: [
      "Where it is set: ONLY in the owner's dashboard, from a phone or computer (never from the tablet): Counter (/app/counter) → card \"PIN del panel / Panel PIN\" → \"Crear PIN / Create PIN\", \"Cambiar PIN / Change PIN\" or \"Quitar PIN / Remove PIN\". The new PIN is 4 to 6 digits, typed twice (\"PIN nuevo\" and \"Repite el PIN\") → \"Guardar\".",
      "Forgotten PIN: it cannot be recovered or shown (it is stored encrypted, nobody can read it, not even MENIUS support). The owner just sets a new one with \"Cambiar PIN\"; the old one is not needed. It works on the tablet right away, and saving it also clears any lockout.",
      "Wrong PIN: the keypad says how many tries are left; after 5 wrong tries the tablet locks for 5 minutes (\"Demasiados intentos. Prueba en m:ss\"), or until the owner saves a new PIN.",
      "The card lists the last entries from the tablet (\"Entró\" or \"PIN incorrecto\", with date and time).",
      "On a linked tablet the PIN is asked for: changing a price, the Drivers list (add, edit, link), editing the specials/soups library in \"Hoy\", \"Ajustes de la tablet\", and every refund or paid cancellation. It unlocks for 10 minutes and locks again when closed; refunds ask for it every time, and the owner gets an email for each refund done from the tablet.",
      "Without a PIN, the tablet shows \"Todavía no hay PIN. El dueño lo crea en el panel → Counter…\" and cannot do any of those things. In the owner's own session (logged in on his phone or computer) the Counter does not ask for the PIN, except for refunds if a PIN exists.",
    ],
  },
  {
    title: "LINKING A TABLET (Counter or Kitchen)",
    lines: [
      "On the tablet: open the MENIUS Counter (or MENIUS Kitchen) app, or menius.app/connect in a browser. It shows a 6-character code and a QR; the code changes every 5 minutes.",
      "The owner scans the QR or goes to menius.app/link (also: dashboard → Counter → \"Conectar una tablet (Counter o Cocina)\"), types the code → \"Sí, conectar esta tablet\". Only the owner account can approve it. \"Ese código venció o no existe\" means it expired: use the new code on the tablet.",
      "A linked tablet needs no password and can only use the Counter and the kitchen screen; it never sees billing, Stripe or keys.",
      "Unlink: dashboard → Counter → \"Tablets conectadas\" → \"Desconectar\", or inside the app Ajustes → \"Esta tablet\" → \"Desconectar esta tablet\".",
      "If a tablet stops reporting for 10+ minutes while the store is open (not paused, not about to close), the owner gets an email.",
    ],
  },
  {
    title: "ORDER LIFECYCLE — what happens with each online order",
    lines: [
      "New order: the Counter rings until someone accepts or rejects it (the ring turns urgent after 30 s by default). A card order only appears once it is paid; an unpaid card checkout never shows up and is cancelled after 25 hours.",
      "Not accepted for 2 minutes: the Counter shows a red band \"N min sin aceptar · se cancela a los 10\" and rings at full volume, and the owner gets ONE email plus a notification in the dashboard bell.",
      "Not accepted for 10 minutes: the order is cancelled automatically and the customer is told (tracking page and email). If it was paid with Stripe it is refunded in full automatically. Wompi or Mercado Pago orders are NOT cancelled or refunded automatically.",
      "Automatic pause: when a pickup or delivery order is cancelled for not being accepted, the store STOPS taking new orders until someone taps \"Reanudar pedidos / Resume orders\" in the Counter (max 24 hours). The Counter shows \"Pedidos en pausa: uno no se aceptó en 10 min.\" and the owner gets an email. This is the first thing to check when an owner says orders stopped coming in.",
      "Automatic closing (still counts as a sale): a pickup in 'Ready' for 30 min is taken as picked up; an accepted order forgotten in preparation (or a delivery ready without a driver) closes after 4 hours; 'On the way' after 3 hours; a served table order after 3 hours.",
      "Scheduled orders: the customer picks \"programar\" at checkout, at least 10 minutes ahead and only within opening hours. While the store is closed, pickup and delivery can only be scheduled. They wait in the Counter tab \"Programados\" and enter as new orders at their time; the 10-minute rule starts then.",
      "Allergies: there is no allergy field. When the customer writes an allergy in the order note (allergy, gluten, nuts, dairy, shellfish, soy, egg, EpiPen…), it shows in red in the Counter and the kitchen, and as an \"ALLERGY\" banner on the ticket.",
    ],
  },
  {
    title: "REFUNDS",
    lines: [
      "Refunds are done ONLY from the Counter, not from Orders in the dashboard. Open the order → \"Más / More\": while in progress, \"Cancelar y devolver $X\" (refunds everything and cancels) or \"Devolver una parte\"; once delivered, \"Reembolsar / Refund\" (all or part). Steps: reason, dishes (when the reason is missing, wrong or badly made), summary, and the owner PIN on a tablet.",
      "The money goes back to the card in 5 to 10 business days, out of the restaurant's Stripe balance; Stripe does not return its processing fee. It cannot be undone, never refunds more than was charged, and a dish cannot be refunded twice. The customer gets an email and sees it on the tracking page.",
      "Wompi or Mercado Pago payments are refunded by the restaurant from that provider's own panel.",
      "This chat cannot refund anything.",
    ],
  },
  {
    title: "PROBLEM CUSTOMERS",
    lines: [
      "When cancelling, \"Problema con el cliente (lo marca)\": \"No estaba / no lo recibió\", \"Nunca vino a buscarlo\" or \"No pagó\". On a pickup in 'Ready', after 15 min the Counter offers \"No vino a buscarlo\".",
      "That customer's next orders arrive with \"Ojo: su último pedido…\", and if the store takes cards with Stripe, the customer must pay online instead of cash.",
      "Remove the flag in Customers → \"Quitar marca\".",
    ],
  },
  {
    title: "EMAILS AND ALERTS (MENIUS has no SMS)",
    lines: [
      "To the customer: receipt when ordering, estimated time when accepted (and a new time only if it gets later), 'Ready' (pickup), 'On the way' (delivery), cancelled, refund, and 'dish not available'. A review request once a day for orders closed 2–26 hours earlier.",
      "To the owner (the email in Settings > Notifications): new order (cash orders when placed, online orders when paid), order not accepted at 2 minutes, automatic pause, tablet offline, refund done from a tablet, Stripe account status changes, a daily summary \"Así fue ayer\" at 7 am (only if there were orders; unsubscribe link in the email), a weekly summary, trial ending 3 days before, Pro activated or cancelled, and failed-payment emails.",
      "The Notifications switch turns off customer emails too. It does NOT stop orders from arriving.",
    ],
  },
  {
    title: "CUSTOMER TRACKING PAGE",
    lines: [
      "After ordering, the customer sees status, time window, progress, address, dishes, and the driver's map while on the way; at the end it asks \"¿Llegó todo bien?\". \"Notify me\" turns on browser alerts; on iPhone Safari it offers \"Agregar a Apple Wallet\" instead (a card that updates by itself). Table orders have a button to call the waiter.",
      "If the customer closed the page, \"My orders\" on the menu recovers open orders from the last 12 hours with their phone number.",
    ],
  },
  {
    title: "TIPS",
    lines: [
      "Settings → \"Propinas\" → \"Guardar propinas\". Tips are only asked when the customer pays by card; on by default for delivery, pickup and table. Defaults: delivery 15/18/20% (minimum $3/$4/$5), pickup and table 10/15/20%; each button 10–30%.",
      "\"Yo pago la comisión de tarjeta de la propina\": the restaurant absorbs the card fee on the tip, and checkout says the full tip goes to the staff.",
      "Tips do not count as sales in reports. Driver tips are listed in Drivers → \"Propinas de tus repartidores\".",
    ],
  },
  {
    title: "PAYMENT METHODS",
    lines: [
      "Cash: paid at pickup, to the driver, or at the table. Drivers report the cash they hand in from their app; the Counter shows it to confirm.",
      "Card: Stripe Connect (the restaurant's own Stripe account). Apple Pay and Google Pay appear by themselves at checkout once Stripe shows ready to charge; nothing to turn on.",
      "Colombia: Wompi with the restaurant's own keys. Other Latin American countries: Mercado Pago with the restaurant's own token (Settings → Mercado Pago card).",
    ],
  },
  {
    title: "PRINTING",
    lines: [
      "Star CloudPRNT printer: Settings → \"Impresoras / Printers\". Prints by itself when the order is created or accepted (as chosen), with no browser open.",
      "Bluetooth or network printer: only through the MENIUS Counter Android app → Ajustes → \"Impresora\", plus the \"Auto-impresión – Imprimir al aceptar\" switch in the Counter.",
      "The kitchen screen has \"Imprimir al entrar a cocina\". With none of these, printing opens the browser's print dialog (Settings → \"Configuración de impresoras (este dispositivo)\").",
      "CloudPRNT status warnings in the Counter: out of paper, cover open, printer error.",
    ],
  },
  {
    title: "APPS",
    lines: [
      "MENIUS Counter (Android): one app for all restaurants; link it with the code (see LINKING A TABLET). It can be the tablet's home screen and opens by itself when the tablet starts; it updates from Google Play and shows \"Nueva versión lista · Reiniciar\". If another app is in front, a notification rings until the Counter is opened.",
      "MENIUS Kitchen (Android): kitchen screen app, linked with a code from Kitchen (KDS) in the dashboard. If it is not available in Google Play yet, use the kitchen screen in a browser (/kds).",
      "MENIUS Repartidor / MENIUS Driver: the driver links it with a 6-character code (Drivers → \"Vincular app\", or Counter → Ajustes → \"Repartidores\" → \"Vincular teléfono\") and gets an alert when the Counter assigns an order. Without the app, the driver can scan the QR on the ticket or in the Counter and share location from the browser.",
    ],
  },
  {
    title: "PUBLIC STORE",
    lines: [
      "Closed days and special hours: Settings → \"Horario de operación\" → \"Feriados y días especiales\".",
      "Daily specials and dishes sold out \"hasta mañana\" reset at the start of the next business day.",
      "Every store has refund, privacy and accessibility pages generated with the restaurant's name and phone; they are the same for every restaurant and are not edited.",
      "Things MENIUS sets on request (no screen for the owner): advance notice per category (e.g. catering 48 h), hiding the store from Google, and the business-day cutoff hour. For these, refer to support.",
    ],
  },
  {
    title: "SUBSCRIPTION",
    lines: [
      "Failed payment: emails on day 0, 1 and 4; Pro is kept for 7 days, then the account moves to Free until it is paid.",
      "Cancelling: Pro stays until the end of the paid period, then Free. Dishes, photos and settings are kept, and the owner can come back from Billing.",
    ],
  },
];

/** Renderiza la guía transversal como bloque del system prompt. */
export function renderProductGuide(): string {
  return PRODUCT_TOPICS.map((t) => `${t.title}:\n${t.lines.map((l) => `- ${l}`).join("\n")}`).join("\n\n");
}
