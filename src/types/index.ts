// ============================================================
// MENIUS — Types
// ============================================================

export type OrderType = 'dine_in' | 'pickup' | 'delivery';
export type PaymentMethod = 'cash' | 'online' | 'wallet';

export interface Restaurant {
  id: string;
  name: string;
  slug: string;
  owner_user_id: string;
  timezone: string;
  currency: string;
  locale?: 'es' | 'en';
  available_locales?: string[];
  logo_url: string | null;
  /** Color del seguimiento del pedido (#RRGGBB). Migración 20261116. */
  brand_color?: string | null;
  cover_image_url?: string | null;
  hero_video_url?: string | null;
  description?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  instagram_url?: string | null;
  google_business_url?: string | null;
  custom_domain?: string | null;
  operating_hours?: Record<string, { open: string; close: string; closed?: boolean }>;
  /** Días puntuales (feriados) que mandan sobre el horario semanal: YYYY-MM-DD → día. */
  special_hours?: Record<string, { open?: string | null; close?: string | null; closed?: boolean | null; fullDay?: boolean | null; label?: string | null } | null> | null;
  notification_whatsapp?: string | null;
  notification_email?: string | null;
  notifications_enabled?: boolean;
  /** Llamada si un pedido no se acepta (Ajustes → Notificaciones). +1XXXXXXXXXX. */
  alert_call_phone?: string | null;
  alert_call_enabled?: boolean;
  /** Idioma de la llamada de aviso; null = el del menú (locale). */
  alert_call_locale?: 'es' | 'en' | null;
  order_types_enabled?: OrderType[];
  payment_methods_enabled?: PaymentMethod[];
  /** ISO timestamp until which online ordering is paused; null = accepting orders */
  orders_paused_until?: string | null;
  /** 'missed_order' = la pausó el sistema porque un pedido no se aceptó; null = a mano. */
  orders_paused_reason?: 'missed_order' | null;
  estimated_delivery_minutes?: number | null;
  delivery_fee?: number | null;
  delivery_min_order?: number | null;
  delivery_radius_km?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  stripe_account_id?: string | null;
  stripe_onboarding_complete?: boolean;
  mp_enabled?: boolean;
  mp_access_token?: string | null;
  /** Wompi (CO) connected with the restaurant's own keys. Secrets never reach the client. */
  wompi_connected?: boolean;
  /** Derived in menu-data (not a DB column): the plan allows online payments. */
  online_payments_allowed?: boolean;
  /** Owner/internal flags (jsonb). `hide_menius_branding` lives here. */
  config_overrides?: Record<string, unknown> | null;
  /** Derived in menu-data (not a DB column): paid plan + owner chose to hide the footer. */
  hide_menius_branding?: boolean;
  /** Derived in menu-data (not a DB column): store color the owner picked
   *  (config_overrides.store_palette, lib/store-theme STORE_PALETTES). */
  store_palette?: string;
  /** Derived in menu-data (not a DB column): config_overrides.pay_hosted_checkout —
   *  pay on Stripe's page instead of inside the store (lib/payments/in-store). */
  pay_hosted_checkout?: boolean;
  is_active?: boolean;
  created_at: string;
  // CFDI / fiscal data (Mexico)
  fiscal_rfc?: string | null;
  fiscal_razon_social?: string | null;
  fiscal_regimen_fiscal?: string | null;
  fiscal_lugar_expedicion?: string | null;
  // Tax configuration
  country_code?: string | null;
  state_code?: string | null;
  tax_rate?: number | null;
  tax_included?: boolean | null;
  tax_label?: string | null;
  /** Owner's tip setup (jsonb, null = defaults). Read it with resolveTipSettings(). */
  tip_settings?: unknown;
}

export interface CfdiRequest {
  id: string;
  order_id: string;
  restaurant_id: string;
  rfc: string;
  razon_social: string;
  cfdi_use: string;
  regimen_fiscal: string;
  cp_domicilio?: string | null;
  status: 'pending' | 'issued' | 'error';
  facturama_id?: string | null;
  xml_url?: string | null;
  pdf_url?: string | null;
  error_message?: string | null;
  created_at: string;
}

export interface Profile {
  user_id: string;
  full_name: string;
  role: 'super_admin' | 'owner' | 'staff';
  default_restaurant_id: string | null;
  created_at: string;
}

export interface ContentTranslation {
  name?: string;
  description?: string;
  /** Modifier options only: a note shown under the group once the diner picks
   *  this option ("Tip: the Bacon Burger already comes with bacon…"). */
  hint?: string;
}

export interface Category {
  id: string;
  restaurant_id: string;
  name: string;
  image_url?: string | null;
  sort_order: number;
  is_active: boolean;
  translations?: Record<string, ContentTranslation>;
  created_at: string;
  available_from?: string | null; // "HH:MM" 24h, null = always available
  available_to?: string | null;   // "HH:MM" 24h
  /** false = sus productos no van a la pantalla ni al ticket de cocina (bebidas, postres). */
  send_to_kitchen?: boolean;
  /** Horas de anticipación con que se piden sus platos (catering: 48). null/0 = sin aviso. */
  min_notice_hours?: number | null;
  /** Parent group for menu navigation on large catalogs (e.g. "Breakfast").
   *  null = ungrouped; the menu falls back to the flat category list. */
  group_name?: string | null;
  /** Sort position of the parent group, shared by every category in it. */
  group_sort_order?: number | null;
  /** Phone layout: 'grid' (big photos) | 'list' (108px thumbnail rows) |
   *  null = automatic (grid on small menus, list on large catalogs).
   *  Tablet and desktop always show a grid. */
  display_mode?: 'grid' | 'list' | null;
}

export type DietaryTag =
  | 'vegetarian' | 'vegan' | 'gluten_free' | 'dairy_free'
  | 'spicy' | 'contains_nuts' | 'keto' | 'organic' | 'halal' | 'kosher';

export interface Product {
  id: string;
  restaurant_id: string;
  category_id: string;
  name: string;
  description: string;
  price: number;
  image_url: string;
  is_active: boolean;
  in_stock?: boolean;
  is_featured?: boolean;
  is_new?: boolean;
  /** When true, this product can only be ordered for dine-in (e.g. alcohol). Enforced server-side in /api/orders. */
  dine_in_only?: boolean;
  /** When true the menu lists this product as a compact row and ignores image_url.
   *  Products with no image_url render as rows too — see showsAsRow() in @/lib/product-display. */
  hide_image?: boolean;
  prep_time_minutes?: number | null;
  translations?: Record<string, ContentTranslation>;
  dietary_tags?: DietaryTag[];
  sort_order: number;
  created_at: string;
  // joined (legacy)
  variants?: ProductVariant[];
  extras?: ProductExtra[];
  // joined (new modifier groups system)
  modifier_groups?: ModifierGroup[];
  /**
   * True when the product has ANY modifier groups, variants, or extras.
   * Set server-side before serialising to the client so that the client
   * can show the correct "Customize / Add" button without needing the
   * full modifier payload in the initial page HTML.
   */
  has_modifiers?: boolean;
  /** 1 = most ordered in last 7d for this restaurant. Set by recalc-popularity cron. */
  popularity_rank?: number | null;
  /** Orders in the last 7 days containing this product. Set by recalc-popularity cron. */
  orders_last_7d?: number | null;
  /** Original price before discount — shown as strikethrough next to current price. */
  compare_at_price?: number | null;
  /** Local restaurant time window when the dish can be ordered (Oatmeal
   *  5:30–11 AM). Both NULL = always. See lib/option-hours. */
  available_from?: string | null;
  available_until?: string | null;
  /** Sopa o especial del día (pestaña "Hoy" del Counter). null = plato normal. */
  daily_kind?: 'soup' | 'special' | null;
  /** Cartelito de la tarjeta ("Chef's Special"). */
  daily_label?: string | null;
  /** Sopa fija: está todos los días. */
  daily_always?: boolean;
  /** Client-only: set by MenuShell when the dish is outside its hours
   *  ("Served 5:30–11 AM"); cards show it instead of "Sold out". */
  unavailable_note?: string | null;
}

export interface ModifierGroup {
  id: string;
  product_id: string;
  name: string;
  selection_type: 'single' | 'multi';
  min_select: number;
  max_select: number;
  is_required: boolean;
  sort_order: number;
  /** 'search' = agregados sin pregunta propia: la hoja los dibuja como buscador
   *  ("Add something else") en vez de botones. See lib/addon-search. */
  display_type?: 'list' | 'grid' | 'search';
  /** When set, this group is only shown — and only required — while that option
   *  of another group is selected. Buccaneer's "Choice of Side" hangs off the
   *  "Deluxe" option: a Regular burger comes with no side, so asking for one
   *  charged the customer for food they'd never receive. NULL = always visible. */
  depends_on_option_id?: string | null;
  /** "Any of these": the group shows while ANY listed option is selected
   *  ("Cheese on Potatoes" with Home Fries, French Fries, Mashed… but not Salad).
   *  When non-empty it is the source of truth and depends_on_option_id mirrors
   *  its first element. Read both through dependencyIds(). */
  depends_on_option_ids?: string[] | null;
  /** How the chosen option is written on the ticket/Counter/cart, with {option}
   *  ("with {option} cheese"). NULL = the option name as is. See lib/modifier-lines. */
  ticket_label?: string | null;
  /** 'line' | 'indent' | 'inline' | 'plate' (own plate: separate item for staff) | 'cook' (meat doneness) | 'name' (choice is the dish name) — see lib/modifier-lines. */
  ticket_layout?: 'line' | 'indent' | 'inline' | 'plate' | 'cook' | 'name' | null;
  /** When set, this group mirrors the content of that origin group: edits fan
   *  out to every sibling that shares the origin. Each product still owns its
   *  own row (product_id stays set), so ordering queries are unaffected.
   *  NULL = standalone group. */
  shared_origin_id?: string | null;
  /** Per-locale overrides, e.g. `{ en: { name: 'Cooking temperature' } }`. */
  translations?: Record<string, ContentTranslation> | null;
  options: ModifierOption[];
}

export interface ModifierOption {
  id: string;
  group_id: string;
  name: string;
  price_delta: number;
  is_default: boolean;
  sort_order: number;
  /** Actual cost of this add-on, used for true margin. NULL = not tracked
   *  (excluded from margin math rather than counted as free). */
  cost_price?: number | null;
  /** Per-locale overrides, e.g. `{ en: { name: 'Bacon' } }`. */
  translations?: Record<string, ContentTranslation> | null;
  /** Local restaurant time window ("05:30", "11:00") when this option can be
   *  ordered — Grits until 11 AM. Both NULL = always. See lib/option-hours. */
  available_from?: string | null;
  available_until?: string | null;
  /** Plato del que sale esta opción ("Which soup?" → Lentil). Se ofrece solo si ese
   *  plato está puesto hoy en el Counter. See lib/linked-options. */
  linked_product_id?: string | null;
  /** Lo calcula /api/product-modifiers: el plato enganchado se agotó hoy. */
  sold_out?: boolean;
  /** Fotito del ítem en carrito/checkout cuando esta opción está elegida (la sopa por tamaño). */
  image_url?: string | null;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  name: string;
  price_delta: number;
  sort_order: number;
}

export interface ProductExtra {
  id: string;
  product_id: string;
  name: string;
  price: number;
  sort_order: number;
}

export type TableStatus = 'available' | 'occupied' | 'reserved';

export interface Table {
  id: string;
  restaurant_id: string;
  name: string;
  qr_code_value: string;
  is_active: boolean;
  status?: TableStatus;
  capacity?: number;
  created_at: string;
}

export type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'almost_ready' | 'ready' | 'out_for_delivery' | 'served' | 'delivered' | 'completed' | 'cancelled';

export interface Order {
  id: string;
  restaurant_id: string;
  table_id: string | null;
  order_number: string;
  status: OrderStatus;
  customer_name: string;
  customer_email?: string;
  customer_phone?: string;
  notes: string;
  total: number;
  tax_amount?: number;
  tip_amount?: number;
  delivery_fee?: number;
  discount_amount?: number;
  order_type?: OrderType;
  payment_method?: PaymentMethod;
  delivery_address?: string;
  table_name?: string | null;
  /** KDS: estaciones que ya marcaron LISTO (migración 20261127). */
  kitchen_stations_done?: string[] | null;
  created_at: string;
  updated_at?: string;
  /** Hora del cobro online (webhooks de pago, migración 20261216a). null = efectivo / sin pagar. */
  paid_at?: string | null;
  estimated_ready_minutes?: number;
  /** Segundos que se suman a la hora prometida (−30…30), para que "+5 min" sea exacto. Migración 20261222a. */
  eta_offset_seconds?: number | null;
  scheduled_for?: string | null;
  include_utensils?: boolean;
  payment_breakdown?: { cash?: number; card?: number; [key: string]: number | undefined } | null;
  // driver tracking
  driver_id?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  driver_assigned_at?: string | null;
  driver_lat?: number | null;
  driver_lng?: number | null;
  driver_tracking_token?: string | null;
  customer_token?: string | null;
  driver_token_expires_at?: string | null;
  driver_picked_up_at?: string | null;
  driver_at_door_at?: string | null;
  /** Pickup: el cliente avisó "Ya llegué" desde su seguimiento. */
  customer_arrived_at?: string | null;
  driver_delivered_at?: string | null;
  delivery_photo_url?: string | null;
  cancellation_reason?: string | null;
  /** Cliente del CRM (lo pone el trigger al crear el pedido). */
  customer_id?: string | null;
  /** Pedidos del cliente en el restaurante hasta este, incluido (1 = cliente nuevo). Lo pone el trigger link_order_to_customer. */
  customer_order_count?: number | null;
  /** Cancelado por culpa del cliente (customer-incidents). */
  incident?: 'not_received' | 'not_paid' | null;
  /** "No hay": platos quitados (lib/orders/item-unavailable parseUnavailable). Migración 20261213. */
  unavailable_items?: unknown;
  /** Lo que ya volvió a la tarjeta en reembolsos parciales ("No hay"). */
  refunded_amount?: number | null;
  // joined
  items?: OrderItem[];
  table?: Table;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  variant_id: string | null;
  qty: number;
  unit_price: number;
  line_total: number;
  notes: string;
  /** Snapshot of the modifier lines at order time ({text, price, indent}[]).
   *  NULL on orders placed before 2026-11-13 — use orderItemModLines(). */
  modifier_lines?: unknown;
  // joined
  product?: Product;
  variant?: ProductVariant;
  extras?: OrderItemExtra[];
}

export interface OrderItemExtra {
  id: string;
  order_item_id: string;
  extra_id: string;
  price: number;
  // joined
  extra?: ProductExtra;
}

// ---- Subscription / Billing ----
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'unpaid' | 'incomplete';

export interface Subscription {
  id: string;
  restaurant_id: string;
  stripe_customer_id: string;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  plan_id: string; // 'starter' | 'pro' | 'business'
  status: SubscriptionStatus;
  current_period_start: string;
  current_period_end: string;
  trial_start: string | null;
  trial_end: string | null;
  canceled_at: string | null;
  max_orders_per_month: number | null;
  max_locations: number | null;
  created_at: string;
  updated_at: string;
}

// ---- Cart (client-side) ----
export interface ModifierSelection {
  group: ModifierGroup;
  selectedOptions: ModifierOption[];
}

export interface CartItem {
  uid?: string;
  product: Product;
  variant: ProductVariant | null;
  extras: ProductExtra[];
  modifierSelections: ModifierSelection[];
  qty: number;
  notes: string;
  lineTotal: number;
}

// ---- Impresión CloudPRNT (migración 20261114_printing_cloudprnt) ----
export type PrinterPrintOn = 'accepted' | 'created';
export type PrintJobKind = 'order' | 'reprint' | 'test' | 'qr';
export type PrintJobStatus = 'queued' | 'sent' | 'printed' | 'failed' | 'cancelled';

/** Fila de `printers` tal como la ve un cliente: `token_hash` está revocado. */
export interface Printer {
  id: string;
  restaurant_id: string;
  name: string;
  mac_address: string | null;
  print_on: PrinterPrintOn;
  /** 1 a 3. */
  copies: number;
  order_types: Array<'delivery' | 'pickup' | 'dine_in'>;
  is_active: boolean;
  last_poll_at: string | null;
  last_asb_status: string | null;
  last_client_info: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

/** Columnas de `printers` que un cliente puede leer (select explícito, sin token_hash). */
export const PRINTER_CLIENT_COLUMNS =
  'id, restaurant_id, name, mac_address, print_on, copies, order_types, is_active, last_poll_at, last_asb_status, last_client_info, created_at, updated_at';

export interface PrintJob {
  id: string;
  restaurant_id: string;
  printer_id: string;
  /** null en los tickets de prueba. */
  order_id: string | null;
  kind: PrintJobKind;
  status: PrintJobStatus;
  not_before: string | null;
  /** Solo sube al reclamar el job (queued → sent). */
  attempts: number;
  copy_index: number;
  media_type: string | null;
  error_code: string | null;
  requested_by: string | null;
  created_at: string;
  sent_at: string | null;
  printed_at: string | null;
}
