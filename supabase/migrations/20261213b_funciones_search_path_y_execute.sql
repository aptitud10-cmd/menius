-- Higiene de funciones señalada por el linter de seguridad de Supabase (2026-12-13).
--
-- 1) search_path fijo. Sin él, la función resuelve nombres de tablas con el
--    search_path de QUIEN la llama. En las SECURITY DEFINER (corren con permisos
--    del dueño) es la vía clásica de escalada: el atacante pone delante un schema
--    con su propia tabla "products" y la función opera sobre ella.
--    Todas estas solo usan tablas de public y funciones del sistema → public, pg_temp.
--    search_code_embeddings usa el tipo/operador de pgvector → también extensions.
--    No cambia lo que hacen: es el mismo search_path que tienen hoy al llamarse desde la API.

alter function public.cleanup_old_chat_messages()      set search_path = public, pg_temp;
alter function public.cleanup_old_notifications()      set search_path = public, pg_temp;
alter function public.decrement_stock_on_order()       set search_path = public, pg_temp;
alter function public.generate_order_number()          set search_path = public, pg_temp;
alter function public.get_product_cooccurrences(uuid, uuid, integer) set search_path = public, pg_temp;
alter function public.redeem_loyalty_points(uuid, uuid, uuid, text, integer, numeric) set search_path = public, pg_temp;
alter function public.restore_stock_on_cancel()        set search_path = public, pg_temp;
alter function public.sync_driver_location_to_order()  set search_path = public, pg_temp;
alter function public.tg_app_devices_updated_at()      set search_path = public, pg_temp;
alter function public.trg_master_style_anchors_touch() set search_path = public, pg_temp;
alter function public.update_reservations_updated_at() set search_path = public, pg_temp;
alter function public.update_stock_status()            set search_path = public, pg_temp;
alter function public.update_updated_at_column()       set search_path = public, pg_temp;
alter function public.search_code_embeddings           set search_path = public, extensions, pg_temp;

-- 2) Funciones de trigger SECURITY DEFINER expuestas como RPC a anon/authenticated.
--    Postgres verifica EXECUTE al CREAR el trigger, no al dispararlo: quitarlo no
--    afecta el alta de usuarios, el log de suscripciones ni el RLS automático.
--
--    NO se tocan (a propósito):
--    - user_owns_restaurant / get_user_restaurant_id / current_device_*: las usan
--      las policies de RLS; sin EXECUTE, las consultas de anon/authenticated fallan.
--    - get_product_cooccurrences: la llama el menú público (MenuShell) con la anon key.
--    - create_restaurant_with_subscription: la llama el onboarding; ya valida
--      owner = auth.uid() y fuerza el plan.

revoke execute on function public.handle_new_user()         from public, anon, authenticated;
revoke execute on function public.log_subscription_change() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable()         from public, anon, authenticated;
