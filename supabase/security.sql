-- MENIUS — RLS real de produccion (menius-prod)
-- Generado desde pg_policies / pg_class via MCP de Supabase el 2026-08-07;
-- regenerado completo desde prod el 2026-12-13 (texto de cada policy tal como
-- lo devuelve pg_policies). 2026-12-15: regeneradas desde prod las 12 tablas de
-- la migración 20261215b (políticas permisivas duplicadas unidas en una por
-- acción y rol; vuelta atrás en supabase/rollback/).
-- FUENTE DE VERDAD de la seguridad a nivel de fila. NO editar a mano: regenerar desde prod.
--
-- Por que existe este archivo:
--   supabase/schema.sql tiene las columnas pero CERO lineas de RLS, asi que no
--   servia para auditar aislamiento. En la ronda 2 de auditoria dos auditores
--   estuvieron a punto de reportar BLOCKERs falsos por leer solo ese dump, y el
--   B6 real (RLS anon abierta en app_devices) vivio meses porque un comentario
--   del codigo afirmaba una proteccion que la DB no tenia. Si vas a razonar
--   sobre quien puede leer o escribir una tabla, leelo aca, no en el codigo.
--
-- Estado al 2026-12-15: 71 tablas en public, 86 policies sobre 44 tablas.
-- Las 27 tablas restantes tienen RLS activo y NINGUNA policy: eso NIEGA todo
-- acceso salvo service_role (verificado con `set local role anon` — 0 filas).
-- Los respaldos _bk_* (49) viven en el schema `archive`, que la API no expone
-- (migración 20261213d).

-- ═══════════════════════════════════════════════════════════════════════
-- 1. RLS habilitado
-- ═══════════════════════════════════════════════════════════════════════
-- Las 71 tablas de public tienen rowsecurity = true y forcerowsecurity = false
-- (el dueño de la tabla y service_role la saltean; es el comportamiento normal
-- de Supabase y de lo que depende createAdminClient()).

ALTER TABLE public.address_entry_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_enhance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_order_push ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_handins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cfdi_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.code_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counter_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboard_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dev_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dev_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_pairings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_pairings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kds_stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_style_anchors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menius_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_modifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_location_latest ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_location_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_notification_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_number_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.panel_access_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_change_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.printers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processed_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_pairings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_views_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_panel_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_traffic_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.style_anchors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_pass_registrations ENABLE ROW LEVEL SECURITY;

-- ═══════════════════════════════════════════════════════════════════════
-- 2. Tablas con RLS y CERO policies  →  solo service_role las ve
-- ═══════════════════════════════════════════════════════════════════════
-- address_entry_notes · ai_enhance_logs · analytics_daily
-- app_device_tokens · app_devices · app_order_push · cash_handins
-- code_embeddings · dev_alerts · dev_conversations · device_pairings
-- device_sessions · driver_alerts · driver_pairings · driver_push_tokens
-- menius_posts · menu_categories · menu_items · notifications
-- order_location_points · order_number_counters · panel_access_log
-- price_change_log · restaurant_panel_pins · restaurant_staff
-- subscription_audit_log · wallet_pass_registrations
--
-- app_devices / app_device_tokens quedaron asi tras cerrar el B6 el 2026-08-07
-- (migration-close-anon-app-devices.sql): antes tenian policies anon con
-- USING (true) que dejaban leer y sobrescribir la PII de todos los clientes.
-- Todo su trafico pasa por /api/app/device* con admin client.

-- ═══════════════════════════════════════════════════════════════════════
-- 3. Policies
-- ═══════════════════════════════════════════════════════════════════════
-- Nota sobre `TO public`: en estas policies "public" es el rol de Postgres
-- (todos), no "acceso publico". El filtro real lo hace el USING — casi todas
-- resuelven auth.uid(), que para anon es NULL y no matchea nada.
-- Ojo con las que SI son abiertas: estan marcadas abajo.

-- ── api_keys ───────────────────────────────────────────────────────────
CREATE POLICY api_keys_owner ON public.api_keys FOR ALL TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── campaigns ──────────────────────────────────────────────────────────
CREATE POLICY campaigns_owner ON public.campaigns FOR ALL TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── categories ─────────────────────────────────────────────────────────
CREATE POLICY owners_delete_categories ON public.categories FOR DELETE TO public
  USING (user_owns_restaurant(restaurant_id));
CREATE POLICY owners_insert_categories ON public.categories FOR INSERT TO public
  WITH CHECK (user_owns_restaurant(restaurant_id));
CREATE POLICY owners_update_categories ON public.categories FOR UPDATE TO public
  USING (user_owns_restaurant(restaurant_id))
  WITH CHECK (user_owns_restaurant(restaurant_id));
CREATE POLICY read_categories ON public.categories FOR SELECT TO public
  USING (((is_active = true) OR user_owns_restaurant(restaurant_id)));

-- ── cfdi_requests ──────────────────────────────────────────────────────
CREATE POLICY cfdi_requests_owner_read ON public.cfdi_requests FOR SELECT TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── chat_messages ──────────────────────────────────────────────────────
CREATE POLICY chat_messages_owner_access ON public.chat_messages FOR ALL TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── counter_settings (20261113g — anon sin acceso, sin DELETE; en supabase_realtime) ──
CREATE POLICY counter_settings_owner_insert ON public.counter_settings FOR INSERT TO authenticated
  WITH CHECK ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY counter_settings_owner_select ON public.counter_settings FOR SELECT TO authenticated
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY counter_settings_owner_update ON public.counter_settings FOR UPDATE TO authenticated
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── customers ──────────────────────────────────────────────────────────
CREATE POLICY customers_no_locked_tablet ON public.customers AS RESTRICTIVE FOR ALL TO authenticated
  USING ((NOT ( SELECT current_session_is_locked_tablet() AS current_session_is_locked_tablet)))
  WITH CHECK ((NOT ( SELECT current_session_is_locked_tablet() AS current_session_is_locked_tablet)));
CREATE POLICY customers_owner_access ON public.customers FOR ALL TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── dashboard_notifications ────────────────────────────────────────────
CREATE POLICY "Users can update own notifications (mark read)" ON public.dashboard_notifications FOR UPDATE TO public
  USING ((restaurant_id IN ( SELECT profiles.default_restaurant_id
   FROM profiles
  WHERE (profiles.user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((restaurant_id IN ( SELECT profiles.default_restaurant_id
   FROM profiles
  WHERE (profiles.user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "Users can view own restaurant notifications" ON public.dashboard_notifications FOR SELECT TO public
  USING ((restaurant_id IN ( SELECT profiles.default_restaurant_id
   FROM profiles
  WHERE (profiles.user_id = ( SELECT auth.uid() AS uid)))));

-- ── drivers ────────────────────────────────────────────────────────────
CREATE POLICY owners_delete_drivers ON public.drivers FOR DELETE TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_insert_drivers ON public.drivers FOR INSERT TO public
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_update_drivers ON public.drivers FOR UPDATE TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY read_drivers ON public.drivers FOR SELECT TO public
  USING (((auth_user_id = ( SELECT auth.uid() AS uid)) OR (restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid))))));

-- ── kds_stations ───────────────────────────────────────────────────────
CREATE POLICY kds_stations_owner ON public.kds_stations FOR ALL TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM (restaurants r
     JOIN profiles p ON ((p.default_restaurant_id = r.id)))
  WHERE (p.user_id = ( SELECT auth.uid() AS uid)))));

-- ── loyalty_accounts / loyalty_config / loyalty_transactions ───────────
CREATE POLICY loyalty_owner ON public.loyalty_accounts FOR ALL TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY loyalty_config_owner ON public.loyalty_config FOR ALL TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY loyalty_tx_owner ON public.loyalty_transactions FOR ALL TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── master_style_anchors ───────────────────────────────────────────────
-- ABIERTA a propósito: catálogo de estilos compartido, sin datos de tenant.
CREATE POLICY "Anyone can read master style anchors" ON public.master_style_anchors FOR SELECT TO public
  USING (true);

-- ── modifier_groups / modifier_options ─────────────────────────────────
CREATE POLICY owners_delete_modifier_groups ON public.modifier_groups FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = modifier_groups.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY owners_insert_modifier_groups ON public.modifier_groups FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = modifier_groups.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY owners_update_modifier_groups ON public.modifier_groups FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = modifier_groups.product_id) AND user_owns_restaurant(p.restaurant_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = modifier_groups.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY read_modifier_groups ON public.modifier_groups FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = modifier_groups.product_id) AND ((p.is_active = true) OR user_owns_restaurant(p.restaurant_id))))));
CREATE POLICY owners_delete_modifier_options ON public.modifier_options FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM (modifier_groups mg
     JOIN products p ON ((p.id = mg.product_id)))
  WHERE ((mg.id = modifier_options.group_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY owners_insert_modifier_options ON public.modifier_options FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (modifier_groups mg
     JOIN products p ON ((p.id = mg.product_id)))
  WHERE ((mg.id = modifier_options.group_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY owners_update_modifier_options ON public.modifier_options FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM (modifier_groups mg
     JOIN products p ON ((p.id = mg.product_id)))
  WHERE ((mg.id = modifier_options.group_id) AND user_owns_restaurant(p.restaurant_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (modifier_groups mg
     JOIN products p ON ((p.id = mg.product_id)))
  WHERE ((mg.id = modifier_options.group_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY read_modifier_options ON public.modifier_options FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM (modifier_groups mg
     JOIN products p ON ((p.id = mg.product_id)))
  WHERE ((mg.id = modifier_options.group_id) AND ((p.is_active = true) OR user_owns_restaurant(p.restaurant_id))))));

-- ── order_items y sus hijos ────────────────────────────────────────────
-- Sin INSERT para anon ni authenticated: las policies public_insert_* se borraron
-- en el cierre de noviembre. El checkout crea el pedido y sus hijos desde
-- /api/orders con service role. La lectura es solo del dueño.
CREATE POLICY owners_read_order_item_extras ON public.order_item_extras FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM (order_items oi
     JOIN orders o ON ((o.id = oi.order_id)))
  WHERE ((oi.id = order_item_extras.order_item_id) AND user_owns_restaurant(o.restaurant_id)))));
CREATE POLICY owners_read_order_item_modifiers ON public.order_item_modifiers FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM (order_items oi
     JOIN orders o ON ((o.id = oi.order_id)))
  WHERE ((oi.id = order_item_modifiers.order_item_id) AND user_owns_restaurant(o.restaurant_id)))));
CREATE POLICY owners_read_order_items ON public.order_items FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM orders o
  WHERE ((o.id = order_items.order_id) AND user_owns_restaurant(o.restaurant_id)))));

-- ── order_location_latest / order_notification_log / order_status_history ──
CREATE POLICY order_location_owner_read ON public.order_location_latest FOR SELECT TO public
  USING ((order_id IN ( SELECT o.id
   FROM (orders o
     JOIN restaurants r ON ((r.id = o.restaurant_id)))
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY restaurant_members_can_read_own_logs ON public.order_notification_log FOR SELECT TO public
  USING ((restaurant_id IN ( SELECT restaurant_staff.restaurant_id
   FROM restaurant_staff
  WHERE (restaurant_staff.user_id = ( SELECT auth.uid() AS uid))
UNION
 SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY order_status_history_owner_read ON public.order_status_history FOR SELECT TO public
  USING ((order_id IN ( SELECT o.id
   FROM (orders o
     JOIN restaurants r ON ((r.id = o.restaurant_id)))
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── orders ─────────────────────────────────────────────────────────────
-- Lectura solo para authenticated: dueño del restaurante o repartidor asignado.
-- anon no tiene ninguna policy de SELECT en orders (0 filas). La vieja
-- public_read_own_order (anon por header x-order-id) se borró en 20261215b: nunca
-- funcionó (fallaba con 42501) y al unir las políticas habría abierto el pedido
-- entero a quien tuviera su UUID. El seguimiento real va por /api/order-track
-- con customer_token.
CREATE POLICY owners_delete_orders ON public.orders FOR DELETE TO public
  USING (user_owns_restaurant(restaurant_id));
CREATE POLICY owners_insert_orders ON public.orders FOR INSERT TO public
  WITH CHECK (user_owns_restaurant(restaurant_id));
CREATE POLICY owners_update_orders ON public.orders FOR UPDATE TO public
  USING (user_owns_restaurant(restaurant_id))
  WITH CHECK (user_owns_restaurant(restaurant_id));
CREATE POLICY read_orders_staff ON public.orders FOR SELECT TO authenticated
  USING ((user_owns_restaurant(restaurant_id) OR (driver_id IN ( SELECT d.id
   FROM drivers d
  WHERE (d.auth_user_id = ( SELECT auth.uid() AS uid))))));

-- ── printers / print_jobs (CloudPRNT, 2026-11-14) ──────────────────────
-- Solo lectura para el dueño (la tablet vinculada es su usuario). Sin policies
-- de escritura: todo se escribe con service role desde server actions.
-- token_hash no está en el grant de columnas (sección 5): ningún cliente lo lee.
CREATE POLICY print_jobs_owner_select ON public.print_jobs FOR SELECT TO authenticated
  USING (user_owns_restaurant(restaurant_id));
CREATE POLICY printers_owner_select ON public.printers FOR SELECT TO authenticated
  USING (user_owns_restaurant(restaurant_id));

-- ── processed_webhook_events ───────────────────────────────────────────
-- USING (false) = nadie salvo service_role. Correcto: es la tabla de
-- idempotencia de los webhooks de Stripe.
CREATE POLICY service_role_only ON public.processed_webhook_events FOR ALL TO public
  USING (false);

-- ── products y satelites ───────────────────────────────────────────────
CREATE POLICY owners_delete_extras ON public.product_extras FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_extras.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY owners_insert_extras ON public.product_extras FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_extras.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY owners_update_extras ON public.product_extras FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_extras.product_id) AND user_owns_restaurant(p.restaurant_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_extras.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY read_extras ON public.product_extras FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_extras.product_id) AND ((p.is_active = true) OR user_owns_restaurant(p.restaurant_id))))));
CREATE POLICY owners_delete_pairings ON public.product_pairings FOR DELETE TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_insert_pairings ON public.product_pairings FOR INSERT TO public
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_update_pairings ON public.product_pairings FOR UPDATE TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY public_read_pairings ON public.product_pairings FOR SELECT TO public
  USING (true);
CREATE POLICY owners_delete_variants ON public.product_variants FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY owners_insert_variants ON public.product_variants FOR INSERT TO public
  WITH CHECK ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY owners_update_variants ON public.product_variants FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND user_owns_restaurant(p.restaurant_id)))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY read_variants ON public.product_variants FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND ((p.is_active = true) OR user_owns_restaurant(p.restaurant_id))))));
CREATE POLICY owners_delete_products ON public.products FOR DELETE TO public
  USING (user_owns_restaurant(restaurant_id));
CREATE POLICY owners_insert_products ON public.products FOR INSERT TO public
  WITH CHECK (user_owns_restaurant(restaurant_id));
CREATE POLICY owners_update_products ON public.products FOR UPDATE TO public
  USING (user_owns_restaurant(restaurant_id))
  WITH CHECK (user_owns_restaurant(restaurant_id));
CREATE POLICY read_products ON public.products FOR SELECT TO public
  USING (((is_active = true) OR user_owns_restaurant(restaurant_id)));

-- ── profiles ───────────────────────────────────────────────────────────
-- El WITH CHECK de users_update_own_profile es el fix del B1 (2026-08-07,
-- migration-profiles-owner-check.sql). Sin el, cualquier dueño podia apuntar su
-- default_restaurant_id al restaurante ajeno y operarlo via las ~16 rutas con
-- service role. NO quitarlo. getTenant() valida lo mismo como segunda capa.
CREATE POLICY users_read_own_profile ON public.profiles FOR SELECT TO public
  USING ((user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY users_update_own_profile ON public.profiles FOR UPDATE TO public
  USING ((user_id = ( SELECT auth.uid() AS uid)))
  WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) AND ((default_restaurant_id IS NULL) OR (EXISTS ( SELECT 1
   FROM restaurants r
  WHERE ((r.id = profiles.default_restaurant_id) AND (r.owner_user_id = ( SELECT auth.uid() AS uid))))))));

-- ── promotions ─────────────────────────────────────────────────────────
CREATE POLICY owners_manage_promotions ON public.promotions FOR ALL TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── push_subscriptions ─────────────────────────────────────────────────
CREATE POLICY admin_all ON public.push_subscriptions FOR ALL TO public
  USING ((( SELECT auth.role() AS role) = 'service_role'::text));

-- ── reservations ───────────────────────────────────────────────────────
CREATE POLICY owners_manage_reservations ON public.reservations FOR ALL TO public
  USING ((restaurant_id IN ( SELECT profiles.default_restaurant_id
   FROM profiles
  WHERE (profiles.user_id = ( SELECT auth.uid() AS uid)))));

-- ── restaurants ────────────────────────────────────────────────────────
-- public_read_restaurant_by_slug es abierta a anon porque el menu publico la
-- necesita. Por eso menu-data.ts DEBE seguir filtrando las columnas sensibles
-- (mp_access_token, wompi_*_enc) antes de mandar nada al cliente: la proteccion
-- de esos secretos NO esta en RLS, esta en el codigo.
-- Ojo: anon solo tiene SELECT sobre la columna `slug` de restaurants (grant por
-- columna), asi que el menu publico se arma desde el servidor de Next.
CREATE POLICY owners_insert_restaurants ON public.restaurants FOR INSERT TO public
  WITH CHECK ((owner_user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY owners_read_own_restaurants ON public.restaurants FOR SELECT TO authenticated
  USING ((owner_user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY owners_update_own_restaurants ON public.restaurants FOR UPDATE TO public
  USING ((owner_user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY public_read_restaurant_by_slug ON public.restaurants FOR SELECT TO anon
  USING (true);

-- ── reviews ────────────────────────────────────────────────────────────
CREATE POLICY owners_delete_reviews ON public.reviews FOR DELETE TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_insert_reviews ON public.reviews FOR INSERT TO public
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_update_reviews ON public.reviews FOR UPDATE TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY read_reviews ON public.reviews FOR SELECT TO public
  USING (((is_visible = true) OR (restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid))))));

-- ── shifts ─────────────────────────────────────────────────────────────
CREATE POLICY shifts_owner ON public.shifts FOR ALL TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM (restaurants r
     JOIN profiles p ON ((p.default_restaurant_id = r.id)))
  WHERE (p.user_id = ( SELECT auth.uid() AS uid)))));

-- ── staff_members ──────────────────────────────────────────────────────
-- W5 de AUDIT_R2: la tabla esta vacia y getTenant() ni la consulta, asi que un
-- staff invitado hoy no puede entrar. Las policies existen, el flujo no.
CREATE POLICY owners_delete_staff ON public.staff_members FOR DELETE TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_insert_staff ON public.staff_members FOR INSERT TO public
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_update_staff ON public.staff_members FOR UPDATE TO public
  USING ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY read_staff ON public.staff_members FOR SELECT TO public
  USING (((user_id = ( SELECT auth.uid() AS uid)) OR (restaurant_id IN ( SELECT r.id
   FROM restaurants r
  WHERE (r.owner_user_id = ( SELECT auth.uid() AS uid))))));

-- ── store_traffic_daily / product_views_daily (2026-11-25) ─────────────
-- Analítica del dueño ("Tu tienda online"), migración 20261126_store_traffic.
-- Solo lectura del dueño. Nadie escribe con la anon key: suma el servidor vía
-- track_store_event() (SECURITY DEFINER, EXECUTE solo service_role; anon y
-- authenticated sin permiso — verificado 2026-11-25).
CREATE POLICY owners_read_product_views ON public.product_views_daily FOR SELECT TO authenticated
  USING (user_owns_restaurant(restaurant_id));
CREATE POLICY owners_read_store_traffic ON public.store_traffic_daily FOR SELECT TO authenticated
  USING (user_owns_restaurant(restaurant_id));

-- ── kds_set_station_done (2026-11-25) ──────────────────────────────────
-- LISTO por estación en el KDS, migración 20261127_kds_stations_done.
-- SECURITY INVOKER: la RLS de orders (owners_update_orders) decide. EXECUTE
-- solo authenticated; anon y public sin permiso (verificado 2026-11-25).

-- ── Tablet y plata (2026-11-26, migración 20261128_tablet_money_guard) ────
-- Las políticas de arriba no distinguen la tablet del dueño. Triggers BEFORE
-- (no políticas) lo hacen en las columnas de plata:
--   guard_tablet_orders_money        orders: montos/pago y DELETE → ninguna tablet
--   guard_tablet_order_items         order_items: toda escritura → ninguna tablet
--   guard_tablet_restaurant_payments restaurants: cobro/impuesto/moneda/país/
--                                    stripe/mp/wompi/plan/dominio y DELETE → ninguna tablet
--   guard_tablet_menu_prices         products/product_variants/product_extras/
--                                    modifier_options: precios y alta/baja → solo con panel PIN
-- Funciones: current_session_is_device(), current_session_is_locked_tablet()
-- (SECURITY DEFINER, EXECUTE authenticated y service_role; anon no). Verificado
-- 2026-11-26 en prod con una sesión de tablet simulada en transacción deshecha:
-- 11/11 casos OK.

-- ── Tablet: clientes y caja (2026-11-26, migración 20261129) ────────────
--   customers_no_locked_tablet  RESTRICTIVE FOR ALL TO authenticated: la tablet
--                               sin PIN no lee ni escribe customers (se suma a
--                               customers_owner_access). Las marcas de "cliente
--                               problema" del Counter las lee/escribe el servidor.
--   guard_tablet_shifts         shifts: toda escritura → ninguna tablet. Abrir y
--                               cerrar turno lo hace el servidor (service role).

-- ── style_anchors ──────────────────────────────────────────────────────
CREATE POLICY "Owners manage their style anchors" ON public.style_anchors FOR ALL TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))))
  WITH CHECK ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── subscriptions ──────────────────────────────────────────────────────
-- Solo lectura del dueño. owners_update_own_subscription y
-- service_insert_subscriptions se borraron: la suscripcion la escribe solo el
-- servidor (webhook de Stripe y cron) con service role.
CREATE POLICY owners_read_own_subscription ON public.subscriptions FOR SELECT TO public
  USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));

-- ── tables ─────────────────────────────────────────────────────────────
CREATE POLICY owners_manage_tables ON public.tables FOR ALL TO public
  USING (user_owns_restaurant(restaurant_id));

-- ── users ──────────────────────────────────────────────────────────────
CREATE POLICY "Users can update their own data" ON public.users FOR UPDATE TO public
  USING ((( SELECT auth.uid() AS uid) = id));
CREATE POLICY "Users can view their own data" ON public.users FOR SELECT TO public
  USING ((( SELECT auth.uid() AS uid) = id));

-- ═══════════════════════════════════════════════════════════════════════
-- 4. Funcion de apoyo
-- ═══════════════════════════════════════════════════════════════════════
-- user_owns_restaurant(uuid) es la que usan las policies de products, orders,
-- categories y tables. Vive en la DB; si cambia, cambia el aislamiento de
-- media plataforma de una sola vez.

-- ═══════════════════════════════════════════════════════════════════════
-- 5. Grants a anon / authenticated
-- ═══════════════════════════════════════════════════════════════════════
-- Casi todas las tablas tienen grants amplios (SELECT/INSERT/UPDATE/DELETE) a
-- anon y authenticated. NO es un agujero por si mismo: RLS es lo que decide, y
-- una tabla con RLS y sin policies devuelve 0 filas (verificado con
-- `set local role anon` sobre dev_alerts, subscription_audit_log, notifications,
-- restaurant_staff, analytics_daily, menu_items, menius_posts, ai_enhance_logs
-- y los backups — 0 en las nueve).
--
-- Excepciones deliberadas ya aplicadas:
--   REVOKE ALL ON public.app_devices FROM anon;        -- B6, 2026-08-07
--   REVOKE ALL ON public.app_device_tokens FROM anon;  -- B6, 2026-08-07
--   restaurants: anon solo SELECT (slug); authenticated SELECT + UPDATE por
--     columnas (50 de 73) y sin INSERT de tabla: la tienda se crea en el servidor.
--   printers / print_jobs (2026-11-14, migración 20261114_printing_cloudprnt):
--     REVOKE ALL FROM anon, authenticated; luego authenticated solo SELECT.
--     printers: SELECT por columnas, SIN token_hash. (Un REVOKE SELECT (col)
--     no le gana al grant de tabla del default ACL: hay que revocar todo.)

-- ═══════════════════════════════════════════════════════════════════════
-- 6. Deteccion de drift
-- ═══════════════════════════════════════════════════════════════════════
-- El cron /api/cron/rls-drift-check (diario, 6am UTC) ya vigila esto: busca
-- policies SELECT/ALL con USING(true) alcanzables por anon/public/authenticated
-- y mailea a ADMIN_ALERT_EMAIL las que no esten en su allowlist justificada.
-- Corrida contra prod el 2026-08-07: devuelve exactamente las 3 aceptadas
-- (master_style_anchors, product_pairings, restaurants) — cero drift.
--
-- Si agregas una policy permisiva a proposito, va en el array ACCEPTED de ese
-- route CON su justificacion, y aca.
