-- 20261205_db_hardening_advisors.sql
-- Endurecimiento + rendimiento según los advisors de Supabase (2026-12-03).
-- Generado desde pg_policies/pg_index de PRODUCCIÓN (no desde migraciones viejas):
-- cada ALTER POLICY conserva la expresión vigente y solo envuelve auth.uid(),
-- auth.role() y current_setting() en (select ...) para que Postgres las evalúe
-- una vez por consulta en lugar de una vez por fila (lint auth_rls_initplan).
-- No cambia qué filas ve nadie.
--
-- Tablas chicas (la mayor ~1k filas): CREATE INDEX sin CONCURRENTLY tarda ms.

-- ── 1. Índices para foreign keys sin índice (unindexed_foreign_keys, 25) ──
CREATE INDEX IF NOT EXISTS idx_device_pairings_approved_by        ON public.device_pairings (approved_by);
CREATE INDEX IF NOT EXISTS idx_device_pairings_restaurant_id      ON public.device_pairings (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_device_sessions_pairing_id         ON public.device_sessions (pairing_id);
CREATE INDEX IF NOT EXISTS idx_driver_pairings_approved_by        ON public.driver_pairings (approved_by);
CREATE INDEX IF NOT EXISTS idx_driver_pairings_driver_id          ON public.driver_pairings (driver_id);
CREATE INDEX IF NOT EXISTS idx_driver_pairings_restaurant_id      ON public.driver_pairings (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_accounts_referred_by       ON public.loyalty_accounts (referred_by_account_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_transactions_order_id      ON public.loyalty_transactions (order_id);
CREATE INDEX IF NOT EXISTS idx_master_style_anchors_updated_by    ON public.master_style_anchors (updated_by);
CREATE INDEX IF NOT EXISTS idx_order_item_extras_extra_id         ON public.order_item_extras (extra_id);
CREATE INDEX IF NOT EXISTS idx_order_item_modifiers_group_id      ON public.order_item_modifiers (group_id);
CREATE INDEX IF NOT EXISTS idx_order_item_modifiers_option_id     ON public.order_item_modifiers (option_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id             ON public.order_items (product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_variant_id             ON public.order_items (variant_id);
CREATE INDEX IF NOT EXISTS idx_order_notification_log_restaurant  ON public.order_notification_log (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_shift_id                    ON public.orders (shift_id);
CREATE INDEX IF NOT EXISTS idx_orders_table_id                    ON public.orders (table_id);
CREATE INDEX IF NOT EXISTS idx_print_jobs_order_restaurant        ON public.print_jobs (order_id, restaurant_id);
CREATE INDEX IF NOT EXISTS idx_print_jobs_printer_restaurant      ON public.print_jobs (printer_id, restaurant_id);
CREATE INDEX IF NOT EXISTS idx_product_pairings_paired_id         ON public.product_pairings (paired_id);
CREATE INDEX IF NOT EXISTS idx_product_views_daily_product_id     ON public.product_views_daily (product_id);
CREATE INDEX IF NOT EXISTS idx_products_station_id                ON public.products (station_id);
CREATE INDEX IF NOT EXISTS idx_reviews_order_id                   ON public.reviews (order_id);
CREATE INDEX IF NOT EXISTS idx_shifts_closed_by                   ON public.shifts (closed_by);
CREATE INDEX IF NOT EXISTS idx_shifts_opened_by                   ON public.shifts (opened_by);

-- ── 2. Índices duplicados (duplicate_index, 3) ──
-- Ninguno respalda un constraint; se conserva el gemelo con más uso.
DROP INDEX IF EXISTS public.order_location_latest_updated_at_idx; -- gemelo: idx_order_location_latest_updated_at
DROP INDEX IF EXISTS public.push_subscriptions_order_id_idx;      -- gemelo: idx_push_subscriptions_order_id (158 scans)
DROP INDEX IF EXISTS public.idx_subscriptions_stripe_id;          -- gemelo: idx_subscriptions_stripe_sub

-- ── 3. Política duplicada en order_items ──
-- public_read_order_items es idéntica a owners_read_order_items (mismo SELECT,
-- mismo rol public, misma expresión con user_owns_restaurant). Verificado en prod.
DROP POLICY IF EXISTS public_read_order_items ON public.order_items;

-- ── 4. RLS: auth.<fn>() → (select auth.<fn>()) (auth_rls_initplan, 24) ──
ALTER POLICY api_keys_owner ON public.api_keys USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY campaigns_owner ON public.campaigns USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY cfdi_requests_owner_read ON public.cfdi_requests USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY chat_messages_owner_access ON public.chat_messages USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY "Users can update own notifications (mark read)" ON public.dashboard_notifications USING ((restaurant_id IN ( SELECT profiles.default_restaurant_id
   FROM profiles
  WHERE (profiles.user_id = (select auth.uid())))))
  WITH CHECK ((restaurant_id IN ( SELECT profiles.default_restaurant_id
   FROM profiles
  WHERE (profiles.user_id = (select auth.uid())))));

ALTER POLICY "Users can view own restaurant notifications" ON public.dashboard_notifications USING ((restaurant_id IN ( SELECT profiles.default_restaurant_id
   FROM profiles
  WHERE (profiles.user_id = (select auth.uid())))));

ALTER POLICY driver_read_own_row ON public.drivers USING ((auth_user_id = (select auth.uid())));

ALTER POLICY drivers_restaurant_owner ON public.drivers USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY kds_stations_owner ON public.kds_stations USING ((restaurant_id IN ( SELECT r.id
   FROM (restaurants r
     JOIN profiles p ON ((p.default_restaurant_id = r.id)))
  WHERE (p.user_id = (select auth.uid())))));

ALTER POLICY loyalty_owner ON public.loyalty_accounts USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY loyalty_config_owner ON public.loyalty_config USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY loyalty_tx_owner ON public.loyalty_transactions USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY order_location_owner_read ON public.order_location_latest USING ((order_id IN ( SELECT o.id
   FROM (orders o
     JOIN restaurants r ON ((r.id = o.restaurant_id)))
  WHERE (r.owner_user_id = (select auth.uid())))));

ALTER POLICY restaurant_members_can_read_own_logs ON public.order_notification_log USING ((restaurant_id IN ( SELECT restaurant_staff.restaurant_id
   FROM restaurant_staff
  WHERE (restaurant_staff.user_id = (select auth.uid()))
UNION
 SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY order_status_history_owner_read ON public.order_status_history USING ((order_id IN ( SELECT o.id
   FROM (orders o
     JOIN restaurants r ON ((r.id = o.restaurant_id)))
  WHERE (r.owner_user_id = (select auth.uid())))));

ALTER POLICY driver_read_assigned_orders ON public.orders USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = (select auth.uid())))));

ALTER POLICY public_read_own_order ON public.orders USING (((id)::text = (((select current_setting('request.headers'::text, true)))::json ->> 'x-order-id'::text)));

ALTER POLICY owners_manage_pairings ON public.product_pairings USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))))
  WITH CHECK ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY admin_all ON public.push_subscriptions USING (((select auth.role()) = 'service_role'::text));

ALTER POLICY owners_manage_reservations ON public.reservations USING ((restaurant_id IN ( SELECT profiles.default_restaurant_id
   FROM profiles
  WHERE (profiles.user_id = (select auth.uid())))));

ALTER POLICY shifts_owner ON public.shifts USING ((restaurant_id IN ( SELECT r.id
   FROM (restaurants r
     JOIN profiles p ON ((p.default_restaurant_id = r.id)))
  WHERE (p.user_id = (select auth.uid())))));

ALTER POLICY "Owners manage their style anchors" ON public.style_anchors USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))))
  WITH CHECK ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = (select auth.uid())))));

ALTER POLICY "Users can update their own data" ON public.users USING (((select auth.uid()) = id));

ALTER POLICY "Users can view their own data" ON public.users USING (((select auth.uid()) = id));
