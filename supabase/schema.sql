-- MENIUS - schema real de produccion (menius-prod)
-- Generado desde information_schema via MCP de Supabase.
-- FUENTE DE VERDAD del schema. NO editar a mano: regenerar desde prod.
-- Tablas: 63 (actualizado 2026-12-08: + address_entry_notes, cash_handins, driver_alerts; + driver_push_tokens.locale, orders.driver_failure_detail — migración 20261208_driver_app_uber; antes: Tablas: 60  (actualizado 2026-11-25: + store_traffic_daily, product_views_daily — migración 20261126_store_traffic; antes: Tablas: 58  (actualizado 2026-11-18: merge de main — + print_jobs, printers, counter_settings))
--
-- ESTE ARCHIVO SOLO TIENE COLUMNAS. No sirve para auditar seguridad: no
-- contiene ni una linea de RLS, POLICY o GRANT. Para eso esta
-- supabase/security.sql, que lista las 69 policies reales de prod, las tablas
-- con RLS y cero policies, y los grants a anon/authenticated.
-- (En la ronda 2 de auditoria dos auditores casi reportan BLOCKERs falsos por
--  leer solo este dump.)

CREATE TABLE public.ai_enhance_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  ip text NOT NULL,
  restaurant_id uuid,
  type text NOT NULL DEFAULT 'enhance'::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  action text
);

CREATE TABLE public.address_entry_notes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  address_key text NOT NULL CHECK (char_length(address_key) >= 3 AND char_length(address_key) <= 300),
  note text NOT NULL CHECK (char_length(note) >= 1 AND char_length(note) <= 280),
  driver_id uuid,
  driver_name text,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.analytics_daily (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid,
  date date NOT NULL,
  total_orders integer DEFAULT 0,
  completed_orders integer DEFAULT 0,
  canceled_orders integer DEFAULT 0,
  total_revenue numeric DEFAULT 0,
  avg_order_value numeric DEFAULT 0,
  delivery_orders integer DEFAULT 0,
  pickup_orders integer DEFAULT 0,
  dine_in_orders integer DEFAULT 0,
  top_selling_items jsonb DEFAULT '[]'::jsonb,
  created_at timestamp with time zone DEFAULT now()
);

-- 2026-12-11 (migración 20261211d): un aviso de la app de clientes por (pedido, token).
--   UNIQUE (order_id, expo_push_token) · FK order_id → orders ON DELETE CASCADE · RLS sin políticas
CREATE TABLE public.app_order_push (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  expo_push_token text NOT NULL,
  platform text NOT NULL DEFAULT 'unknown'::text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.app_device_tokens (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  device_id uuid NOT NULL,
  expo_push_token text NOT NULL,
  platform text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  last_used_at timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.app_devices (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  device_uuid text NOT NULL,
  platform text NOT NULL,
  app_version text,
  os_version text,
  display_name text,
  phone text,
  phone_verified_at timestamp with time zone,
  email text,
  favorites jsonb NOT NULL DEFAULT '[]'::jsonb,
  addresses jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_seen_at timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.campaigns (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  type text NOT NULL DEFAULT 'whatsapp'::text,
  audience text NOT NULL DEFAULT 'all'::text,
  message_preview text,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.cash_handins (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  driver_id uuid NOT NULL,
  amount numeric NOT NULL CHECK (amount >= 0::numeric),
  collected numeric NOT NULL DEFAULT 0 CHECK (collected >= 0::numeric),
  tips numeric NOT NULL DEFAULT 0 CHECK (tips >= 0::numeric),
  currency text NOT NULL DEFAULT 'USD'::text,
  order_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  handed_at timestamp with time zone NOT NULL DEFAULT now(),
  confirmed_at timestamp with time zone,
  confirmed_amount numeric CHECK (confirmed_amount >= 0::numeric),
  confirmed_by text
);

CREATE TABLE public.categories (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid NOT NULL,
  name text NOT NULL,
  sort_order integer DEFAULT 0,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  available_from time without time zone,
  available_to time without time zone,
  group_name text,
  group_sort_order integer,
  send_to_kitchen boolean NOT NULL DEFAULT true,
  min_notice_hours integer,
  display_mode text
);

CREATE TABLE public.cfdi_requests (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  rfc text NOT NULL,
  razon_social text NOT NULL,
  cfdi_use text NOT NULL,
  regimen_fiscal text NOT NULL,
  cp_domicilio text,
  status text NOT NULL DEFAULT 'pending'::text,
  facturama_id text,
  xml_url text,
  pdf_url text,
  error_message text,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.chat_messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.code_embeddings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  file_path text NOT NULL,
  chunk_index integer NOT NULL DEFAULT 0,
  content text NOT NULL,
  embedding USER-DEFINED,
  sha text,
  indexed_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.counter_settings (
  restaurant_id uuid NOT NULL,
  sound_theme text NOT NULL DEFAULT 'firma'::text,
  sound_volume smallint NOT NULL DEFAULT 80,
  screen_theme text NOT NULL DEFAULT 'menius'::text,
  custom_accent text,
  staff_can_customize boolean NOT NULL DEFAULT true,
  urgent_after_seconds smallint NOT NULL DEFAULT 30,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);

CREATE TABLE public.customers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  name text NOT NULL DEFAULT ''::text,
  email text,
  phone text,
  address text,
  total_orders integer NOT NULL DEFAULT 0,
  total_spent numeric NOT NULL DEFAULT 0,
  last_order_at timestamp with time zone,
  notes text DEFAULT ''::text,
  tags ARRAY DEFAULT '{}'::text[],
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  incident_count integer NOT NULL DEFAULT 0,
  last_incident text CHECK (last_incident = ANY (ARRAY['not_received'::text, 'not_paid'::text])),
  last_incident_at timestamp with time zone
);

CREATE TABLE public.dashboard_notifications (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  type text NOT NULL,
  title text NOT NULL,
  body text,
  action_url text,
  metadata jsonb DEFAULT '{}'::jsonb,
  is_read boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.dev_conversations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  title text,
  model text DEFAULT 'claude-sonnet-4-5'::text,
  messages jsonb DEFAULT '[]'::jsonb,
  user_id text DEFAULT 'admin'::text
);

CREATE TABLE public.api_keys (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  name text NOT NULL,
  key_hash text NOT NULL,
  prefix text NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  last_used_at timestamp with time zone
);

CREATE TABLE public.dev_alerts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  type text NOT NULL DEFAULT 'system'::text,
  title text NOT NULL,
  message text NOT NULL DEFAULT ''::text,
  severity text NOT NULL DEFAULT 'medium'::text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  resolved_at timestamp with time zone
);

CREATE TABLE public.driver_pairings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (code ~ '^[A-Z2-9]{6}$'::text),
  secret_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'consumed'::text])),
  restaurant_id uuid,
  driver_id uuid,
  approved_by uuid,
  approved_at timestamp with time zone,
  consumed_at timestamp with time zone,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.driver_push_tokens (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL,
  expo_token text NOT NULL UNIQUE CHECK (char_length(expo_token) <= 200),
  platform text NOT NULL CHECK (platform = ANY (ARRAY['android'::text, 'ios'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  locale text CHECK (locale = ANY (ARRAY['es'::text, 'en'::text]))
);

CREATE TABLE public.driver_alerts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  driver_id uuid NOT NULL,
  order_id uuid,
  kind text NOT NULL DEFAULT 'emergency'::text CHECK (kind = ANY (ARRAY['emergency'::text])),
  lat double precision,
  lng double precision,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  acknowledged_at timestamp with time zone,
  acknowledged_by text
);

CREATE TABLE public.drivers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  name text NOT NULL,
  phone text NOT NULL DEFAULT ''::text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  auth_user_id uuid,
  phone_e164 text
);

CREATE TABLE public.kds_stations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#06c167'::text,
  position integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.legal_acceptances (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  document text NOT NULL CHECK (document = ANY (ARRAY['terms'::text, 'privacy'::text, 'alert_call'::text])),
  version text NOT NULL,
  locale text NOT NULL CHECK (locale = ANY (ARRAY['es'::text, 'en'::text])),
  phone text,
  ip text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.loyalty_accounts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  customer_phone text NOT NULL,
  customer_email text,
  customer_name text,
  points integer NOT NULL DEFAULT 0,
  lifetime_points integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  referral_code text,
  referred_by_account_id uuid,
  referral_count integer NOT NULL DEFAULT 0
);

CREATE TABLE public.loyalty_config (
  restaurant_id uuid NOT NULL,
  enabled boolean DEFAULT false,
  points_per_peso numeric DEFAULT 1.0,
  min_redeem_points integer DEFAULT 100,
  peso_per_point numeric DEFAULT 0.10,
  welcome_points integer DEFAULT 0,
  updated_at timestamp with time zone DEFAULT now(),
  referral_enabled boolean NOT NULL DEFAULT false,
  referral_points_referrer integer NOT NULL DEFAULT 0,
  referral_points_referee integer NOT NULL DEFAULT 0
);

CREATE TABLE public.loyalty_transactions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  account_id uuid NOT NULL,
  order_id uuid,
  type text NOT NULL,
  points integer NOT NULL,
  description text,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.master_style_anchors (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  category_slug text NOT NULL,
  display_name text NOT NULL,
  aliases ARRAY NOT NULL DEFAULT '{}'::text[],
  anchor_url text,
  notes text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);

CREATE TABLE public.menius_posts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  platform text NOT NULL,
  post_type text NOT NULL,
  language text NOT NULL DEFAULT 'es'::text,
  hook text NOT NULL DEFAULT ''::text,
  caption text NOT NULL DEFAULT ''::text,
  hashtags text NOT NULL DEFAULT ''::text,
  cta text NOT NULL DEFAULT ''::text,
  image_url text,
  image_idea text,
  best_time text,
  tip text,
  status text NOT NULL DEFAULT 'draft'::text,
  source text NOT NULL DEFAULT 'auto'::text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  published_at timestamp with time zone,
  external_post_id text
);

CREATE TABLE public.menu_categories (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid,
  name character varying NOT NULL,
  description text,
  display_order integer DEFAULT 0,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.menu_items (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid,
  category_id uuid,
  name character varying NOT NULL,
  description text,
  price numeric NOT NULL,
  image_url text,
  is_available boolean DEFAULT true,
  is_featured boolean DEFAULT false,
  preparation_time_minutes integer DEFAULT 15,
  modifiers jsonb DEFAULT '[]'::jsonb,
  dietary_tags ARRAY DEFAULT '{}'::text[],
  ai_generated_description text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.modifier_groups (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  product_id uuid NOT NULL,
  name text NOT NULL,
  selection_type text NOT NULL DEFAULT 'single'::text,
  min_select integer NOT NULL DEFAULT 0,
  max_select integer NOT NULL DEFAULT 1,
  is_required boolean NOT NULL DEFAULT false,
  sort_order integer DEFAULT 0,
  display_type text NOT NULL DEFAULT 'list'::text,
  depends_on_option_id uuid,
  translations jsonb,
  shared_origin_id uuid,
  ticket_label text,
  ticket_layout text NOT NULL DEFAULT 'line'::text,
  depends_on_option_ids uuid[]
);

CREATE TABLE public.modifier_options (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  group_id uuid NOT NULL,
  name text NOT NULL,
  price_delta numeric DEFAULT 0,
  is_default boolean DEFAULT false,
  sort_order integer DEFAULT 0,
  cost_price numeric DEFAULT NULL::numeric,
  translations jsonb,
  available_from time without time zone,
  available_until time without time zone,
  linked_product_id uuid,
  image_url text
);

CREATE TABLE public.notifications (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  user_id uuid,
  restaurant_id uuid,
  type character varying NOT NULL,
  title character varying NOT NULL,
  message text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  is_read boolean DEFAULT false,
  read_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.order_item_extras (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  order_item_id uuid NOT NULL,
  extra_id uuid NOT NULL,
  price numeric NOT NULL DEFAULT 0
);

CREATE TABLE public.order_item_modifiers (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  order_item_id uuid NOT NULL,
  group_id uuid,
  option_id uuid,
  group_name text NOT NULL,
  option_name text NOT NULL,
  price_delta numeric NOT NULL DEFAULT 0
);

CREATE TABLE public.order_items (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  order_id uuid NOT NULL,
  product_id uuid NOT NULL,
  variant_id uuid,
  qty integer NOT NULL DEFAULT 1,
  unit_price numeric NOT NULL DEFAULT 0,
  line_total numeric NOT NULL DEFAULT 0,
  notes text DEFAULT ''::text,
  product_name text DEFAULT ''::text,
  variant_name text DEFAULT ''::text,
  modifier_lines jsonb
);

CREATE TABLE public.order_location_latest (
  order_id uuid NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  accuracy double precision,
  recorded_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.order_location_points (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  order_id uuid NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  accuracy double precision,
  recorded_at timestamp with time zone NOT NULL,
  received_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.order_notification_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  event text NOT NULL,
  channel text NOT NULL,
  success boolean NOT NULL,
  error_code text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.order_number_counters (
  restaurant_id uuid NOT NULL,
  day date NOT NULL,
  last_value integer NOT NULL
);

CREATE TABLE public.order_refunds (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  order_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind = ANY (ARRAY['cancel'::text, 'partial'::text])),
  amount numeric NOT NULL CHECK (amount > (0)::numeric),
  reason text NOT NULL,
  note text,
  items jsonb,
  via text NOT NULL CHECK (via = ANY (ARRAY['counter'::text, 'tablet'::text])),
  stripe_refund_id text,
  request_id text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.order_status_history (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  from_status text,
  to_status text NOT NULL,
  note text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.orders (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid NOT NULL,
  table_id uuid,
  order_number text NOT NULL,
  status text NOT NULL DEFAULT 'pending'::text,
  customer_name text DEFAULT ''::text,
  notes text DEFAULT ''::text,
  total numeric DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  payment_status text DEFAULT 'pending'::text,
  payment_intent_id text DEFAULT ''::text,
  promo_code text DEFAULT ''::text,
  discount_amount numeric DEFAULT 0,
  order_type text DEFAULT 'dine_in'::text,
  payment_method text DEFAULT 'cash'::text,
  delivery_address text,
  customer_email text,
  customer_phone text,
  tip_amount numeric DEFAULT 0,
  delivery_fee numeric DEFAULT 0,
  driver_name text,
  driver_phone text,
  driver_id uuid,
  driver_assigned_at timestamp with time zone,
  estimated_ready_minutes integer,
  eta_offset_seconds smallint DEFAULT 0 NOT NULL CONSTRAINT orders_eta_offset_seconds_range CHECK (eta_offset_seconds BETWEEN -30 AND 30),
  cancellation_reason text,
  idempotency_key text,
  scheduled_for timestamp with time zone,
  driver_lat double precision,
  driver_lng double precision,
  driver_updated_at timestamp with time zone,
  driver_tracking_token text,
  delivery_photo_url text,
  table_name text,
  include_utensils boolean DEFAULT true,
  tax_amount numeric DEFAULT 0,
  payment_breakdown jsonb,
  loyalty_discount numeric DEFAULT 0,
  loyalty_points_redeemed integer DEFAULT 0,
  driver_token_expires_at timestamp with time zone,
  customer_token uuid DEFAULT gen_random_uuid(),
  driver_picked_up_at timestamp with time zone,
  driver_at_door_at timestamp with time zone,
  driver_delivered_at timestamp with time zone,
  utensils boolean DEFAULT false,
  updated_at timestamp with time zone DEFAULT now(),
  customer_locale text DEFAULT 'es'::text,
  prepared_at timestamp with time zone,
  paid_at timestamp with time zone,
  delivery_instructions text,
  delivery_lat double precision,
  delivery_lng double precision,
  customer_id uuid,
  customer_order_count integer,
  shift_id uuid,
  customer_arrived_at timestamp with time zone,
  driver_wait_started_at timestamp with time zone,
  customer_coming_at timestamp with time zone,
  delivery_failed_at timestamp with time zone,
  delivery_failure_reason text,
  batch_id uuid,
  batch_seq smallint,
  incident text CHECK (incident = ANY (ARRAY['not_received'::text, 'not_paid'::text])),
  kitchen_stations_done uuid[] NOT NULL DEFAULT '{}'::uuid[],
  driver_issue text CHECK (driver_issue = ANY (ARRAY['no_answer'::text, 'cant_find'::text, 'skipped'::text, 'failed'::text])),
  driver_issue_at timestamp with time zone,
  delivery_proof text CHECK (delivery_proof = ANY (ARRAY['photo'::text, 'hand'::text])),
  driver_offered_at timestamp with time zone,
  driver_accepted_at timestamp with time zone,
  driver_declined_at timestamp with time zone,
  driver_declined_name text,
  driver_failure_detail text CHECK (driver_failure_detail = ANY (ARRAY['no_show'::text, 'bad_address'::text, 'refused'::text, 'damaged'::text, 'other'::text])),
  stripe_account_id text,
  unavailable_items jsonb,
  refunded_amount numeric NOT NULL DEFAULT 0
);

CREATE TABLE public.device_pairings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (code ~ '^[A-Z2-9]{6}$'::text),
  secret_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending'::text CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'consumed'::text])),
  restaurant_id uuid,
  approved_by uuid,
  approved_at timestamp with time zone,
  consumed_at timestamp with time zone,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  request_city text,
  request_region text,
  request_country text,
  from_counter_app boolean NOT NULL DEFAULT false
);

CREATE TABLE public.device_sessions (
  session_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  pairing_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  panel_unlocked_until timestamp with time zone
);

CREATE TABLE public.panel_access_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  session_id uuid,
  success boolean NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.product_views_daily (
  restaurant_id uuid NOT NULL,
  day date NOT NULL,
  product_id uuid NOT NULL,
  views integer NOT NULL DEFAULT 0
);

CREATE TABLE public.restaurant_panel_pins (
  restaurant_id uuid NOT NULL,
  pin_hash text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamp with time zone,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.price_change_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  old_price numeric NOT NULL,
  new_price numeric NOT NULL,
  source text NOT NULL,
  is_undo boolean NOT NULL DEFAULT false,
  session_id uuid,
  user_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.print_jobs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  printer_id uuid NOT NULL,
  order_id uuid,
  kind text NOT NULL CHECK ((kind = ANY (ARRAY['order'::text, 'reprint'::text, 'test'::text, 'qr'::text]))),
  status text NOT NULL DEFAULT 'queued'::text CHECK ((status = ANY (ARRAY['queued'::text, 'sent'::text, 'printed'::text, 'failed'::text, 'cancelled'::text]))),
  not_before timestamp with time zone,
  attempts smallint NOT NULL DEFAULT 0,
  copy_index smallint NOT NULL DEFAULT 1,
  media_type text,
  error_code text,
  requested_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  sent_at timestamp with time zone,
  printed_at timestamp with time zone
);

CREATE TABLE public.printers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  name text NOT NULL DEFAULT 'Counter'::text,
  token_hash text NOT NULL,
  mac_address text,
  print_on text NOT NULL DEFAULT 'accepted'::text CHECK ((print_on = ANY (ARRAY['accepted'::text, 'created'::text]))),
  copies smallint NOT NULL DEFAULT 1 CHECK (((copies >= 1) AND (copies <= 3))),
  order_types text[] NOT NULL DEFAULT '{delivery,pickup,dine_in}'::text[],
  is_active boolean NOT NULL DEFAULT true,
  last_poll_at timestamp with time zone,
  last_asb_status text,
  last_client_info jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  last_status_code text
);

CREATE TABLE public.processed_webhook_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  event_id text NOT NULL,
  event_type text NOT NULL,
  processed_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.product_extras (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  product_id uuid NOT NULL,
  name text NOT NULL,
  price numeric DEFAULT 0,
  sort_order integer DEFAULT 0
);

CREATE TABLE public.product_pairings (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid NOT NULL,
  product_id uuid NOT NULL,
  paired_id uuid NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.product_variants (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  product_id uuid NOT NULL,
  name text NOT NULL,
  price_delta numeric DEFAULT 0,
  sort_order integer DEFAULT 0
);

CREATE TABLE public.products (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid NOT NULL,
  category_id uuid NOT NULL,
  name text NOT NULL,
  description text DEFAULT ''::text,
  price numeric NOT NULL DEFAULT 0,
  image_url text DEFAULT ''::text,
  is_active boolean DEFAULT true,
  sort_order integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  dietary_tags ARRAY DEFAULT '{}'::text[],
  in_stock boolean DEFAULT true,
  is_featured boolean DEFAULT false,
  is_new boolean DEFAULT false,
  translations jsonb,
  prep_time_minutes integer,
  station_id uuid,
  popularity_rank integer,
  orders_last_7d integer DEFAULT 0,
  cost_price numeric DEFAULT NULL::numeric,
  stock_qty integer,
  low_stock_threshold integer DEFAULT 5,
  track_inventory boolean DEFAULT false,
  compare_at_price numeric DEFAULT NULL::numeric,
  hide_image boolean NOT NULL DEFAULT false,
  dine_in_only boolean NOT NULL DEFAULT false,
  available_from time without time zone,
  available_until time without time zone,
  daily_kind text,
  daily_always boolean NOT NULL DEFAULT false,
  daily_label text,
  daily_last_on date,
  in_stock_until timestamp with time zone
);

CREATE TABLE public.profiles (
  user_id uuid NOT NULL,
  full_name text NOT NULL DEFAULT ''::text,
  role text NOT NULL DEFAULT 'owner'::text,
  default_restaurant_id uuid,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.promotions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  code text NOT NULL,
  description text DEFAULT ''::text,
  discount_type text NOT NULL,
  discount_value numeric NOT NULL DEFAULT 0,
  min_order numeric DEFAULT 0,
  max_uses integer,
  current_uses integer DEFAULT 0,
  is_active boolean DEFAULT true,
  starts_at timestamp with time zone DEFAULT now(),
  expires_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now()
);

-- Indices unicos en prod (verificado 2026-11-10, pg_indexes):
--   (push_subscriptions_endpoint_key UNIQUE (endpoint) quitado 2026-11-10, migracion 20261110d)
--   push_subscriptions_order_endpoint UNIQUE INDEX (order_id, endpoint)
-- /api/push/subscribe usa onConflict 'order_id,endpoint'.
CREATE TABLE public.push_subscriptions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  endpoint text NOT NULL,
  keys_p256dh text NOT NULL,
  keys_auth text NOT NULL,
  order_id uuid,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.reservations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  customer_name text NOT NULL,
  customer_phone text,
  customer_email text,
  party_size integer NOT NULL DEFAULT 2,
  reserved_date date NOT NULL,
  reserved_time time without time zone NOT NULL,
  duration_min integer NOT NULL DEFAULT 90,
  notes text,
  status text NOT NULL DEFAULT 'pending'::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.restaurant_staff (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid,
  user_id uuid,
  role character varying NOT NULL,
  permissions jsonb DEFAULT '{}'::jsonb,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.restaurants (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  name text NOT NULL,
  slug text NOT NULL,
  owner_user_id uuid NOT NULL,
  timezone text DEFAULT 'America/Mexico_City'::text,
  currency text DEFAULT 'MXN'::text,
  logo_url text,
  created_at timestamp with time zone DEFAULT now(),
  description text DEFAULT ''::text,
  address text DEFAULT ''::text,
  phone text DEFAULT ''::text,
  email text DEFAULT ''::text,
  website text DEFAULT ''::text,
  operating_hours jsonb DEFAULT '{}'::jsonb,
  is_active boolean DEFAULT true,
  locale text DEFAULT 'es'::text,
  order_types_enabled jsonb DEFAULT '["dine_in", "pickup"]'::jsonb,
  payment_methods_enabled jsonb DEFAULT '["cash"]'::jsonb,
  notification_whatsapp text,
  notification_email text,
  notifications_enabled boolean DEFAULT true,
  custom_domain text,
  cover_image_url text,
  estimated_delivery_minutes integer,
  stripe_account_id text,
  stripe_onboarding_complete boolean DEFAULT false,
  delivery_fee numeric DEFAULT 0,
  orders_paused_until timestamp with time zone,
  busy_extra_minutes smallint NOT NULL DEFAULT 0,
  busy_until timestamp with time zone,
  counter_seen_at timestamp with time zone,
  counter_offline_alerted_at timestamp with time zone,
  counter_app_version text,
  latitude double precision,
  longitude double precision,
  fiscal_rfc text,
  fiscal_razon_social text,
  fiscal_regimen_fiscal text,
  fiscal_lugar_expedicion text,
  reservations_enabled boolean NOT NULL DEFAULT false,
  reservation_slot_minutes integer NOT NULL DEFAULT 30,
  reservation_max_party_size integer NOT NULL DEFAULT 10,
  reservation_open_days ARRAY NOT NULL DEFAULT ARRAY['mon'::text, 'tue'::text, 'wed'::text, 'thu'::text, 'fri'::text, 'sat'::text, 'sun'::text],
  reservation_open_time time without time zone NOT NULL DEFAULT '12:00:00'::time without time zone,
  reservation_close_time time without time zone NOT NULL DEFAULT '22:00:00'::time without time zone,
  country_code text,
  state_code text,
  tax_rate numeric DEFAULT 0,
  tax_included boolean DEFAULT false,
  tax_label text DEFAULT 'Tax'::text,
  available_locales jsonb,
  delivery_radius_km numeric DEFAULT NULL::numeric,
  delivery_min_order numeric DEFAULT 0,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  mp_access_token text,
  mp_enabled boolean NOT NULL DEFAULT false,
  google_business_url text,
  domain_verified boolean NOT NULL DEFAULT false,
  config_overrides jsonb DEFAULT '{}'::jsonb,
  cuisine_type text,
  is_legacy_free boolean NOT NULL DEFAULT false,
  hero_video_url text,
  instagram_url text,
  wompi_public_key text,
  wompi_integrity_secret_enc text,
  wompi_events_secret_enc text,
  wompi_connected boolean NOT NULL DEFAULT false,
  brand_color text,
  day_cutoff time without time zone NOT NULL DEFAULT '05:00:00'::time without time zone,
  daily_reset_on date,
  special_hours jsonb,
  orders_paused_reason text,
  tip_settings jsonb,
  stripe_connect_notified text,
  alert_call_phone text CHECK (alert_call_phone IS NULL OR alert_call_phone ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$'::text),
  alert_call_enabled boolean NOT NULL DEFAULT false,
  alert_call_locale text CHECK (alert_call_locale IS NULL OR alert_call_locale = ANY (ARRAY['es'::text, 'en'::text]))
);

CREATE TABLE public.reviews (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  order_id uuid,
  customer_name text NOT NULL DEFAULT ''::text,
  rating integer NOT NULL,
  comment text DEFAULT ''::text,
  is_visible boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  owner_response text,
  ai_suggested_response text
);

CREATE TABLE public.shifts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  opened_by uuid,
  closed_by uuid,
  opening_cash numeric NOT NULL DEFAULT 0,
  closing_cash numeric,
  expected_cash numeric,
  cash_difference numeric,
  total_orders integer NOT NULL DEFAULT 0,
  total_revenue numeric NOT NULL DEFAULT 0,
  total_cash numeric NOT NULL DEFAULT 0,
  total_card numeric NOT NULL DEFAULT 0,
  notes text,
  opened_at timestamp with time zone NOT NULL DEFAULT now(),
  closed_at timestamp with time zone
);

CREATE TABLE public.staff_members (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  user_id uuid,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT ''::text,
  role text NOT NULL DEFAULT 'staff'::text,
  status text NOT NULL DEFAULT 'pending'::text,
  invited_at timestamp with time zone DEFAULT now(),
  accepted_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.store_traffic_daily (
  restaurant_id uuid NOT NULL,
  day date NOT NULL,
  source text NOT NULL CHECK (source = ANY (ARRAY['table_qr'::text, 'google'::text, 'social'::text, 'direct'::text, 'other'::text])),
  visits integer NOT NULL DEFAULT 0,
  carts integer NOT NULL DEFAULT 0,
  checkouts integer NOT NULL DEFAULT 0,
  orders integer NOT NULL DEFAULT 0
);

CREATE TABLE public.style_anchors (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  category_name text NOT NULL,
  anchor_url text NOT NULL,
  style text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.subscription_audit_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  action text NOT NULL,
  old_status text,
  new_status text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.subscriptions (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid,
  plan_id character varying NOT NULL,
  status character varying NOT NULL,
  stripe_subscription_id character varying,
  stripe_customer_id character varying,
  stripe_price_id character varying,
  current_period_start timestamp with time zone,
  current_period_end timestamp with time zone,
  trial_start timestamp with time zone,
  trial_end timestamp with time zone,
  canceled_at timestamp with time zone,
  max_orders_per_month integer,
  max_locations integer DEFAULT 1,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  cancel_at timestamp with time zone,
  past_due_since timestamp with time zone,
  dunning_stage smallint NOT NULL DEFAULT 0,
  trial_ending_reminder_sent_at timestamp with time zone
);

CREATE TABLE public.tables (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  restaurant_id uuid NOT NULL,
  name text NOT NULL,
  qr_code_value text NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.users (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  email character varying NOT NULL,
  full_name character varying,
  phone character varying,
  role character varying NOT NULL DEFAULT 'customer'::character varying,
  avatar_url text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.wallet_pass_registrations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  device_library_id text NOT NULL,
  push_token text NOT NULL,
  pass_type_id text NOT NULL,
  pass_updated_at timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
