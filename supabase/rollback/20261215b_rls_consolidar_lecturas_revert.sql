-- VUELTA ATRÁS de 20261215b_rls_consolidar_lecturas.sql (NO es una migración:
-- está fuera de migrations/ para que nada la aplique sola). Correr a mano solo
-- si la consolidación rompe algo. Recrea las 27 políticas tal como estaban en
-- prod el 2026-12-15 (pg_policies), incluida public_read_own_order (muerta).
-- Las 3 de restaurants que la migración no toca no se repiten aquí, salvo
-- owners_read_own_restaurants, que la migración recrea TO authenticated.
BEGIN;
DROP POLICY read_categories ON public.categories;
DROP POLICY owners_insert_categories ON public.categories;
DROP POLICY owners_update_categories ON public.categories;
DROP POLICY owners_delete_categories ON public.categories;
DROP POLICY read_products ON public.products;
DROP POLICY owners_insert_products ON public.products;
DROP POLICY owners_update_products ON public.products;
DROP POLICY owners_delete_products ON public.products;
DROP POLICY read_modifier_groups ON public.modifier_groups;
DROP POLICY owners_insert_modifier_groups ON public.modifier_groups;
DROP POLICY owners_update_modifier_groups ON public.modifier_groups;
DROP POLICY owners_delete_modifier_groups ON public.modifier_groups;
DROP POLICY read_modifier_options ON public.modifier_options;
DROP POLICY owners_insert_modifier_options ON public.modifier_options;
DROP POLICY owners_update_modifier_options ON public.modifier_options;
DROP POLICY owners_delete_modifier_options ON public.modifier_options;
DROP POLICY read_extras ON public.product_extras;
DROP POLICY owners_insert_extras ON public.product_extras;
DROP POLICY owners_update_extras ON public.product_extras;
DROP POLICY owners_delete_extras ON public.product_extras;
DROP POLICY read_variants ON public.product_variants;
DROP POLICY owners_insert_variants ON public.product_variants;
DROP POLICY owners_update_variants ON public.product_variants;
DROP POLICY owners_delete_variants ON public.product_variants;
DROP POLICY owners_insert_pairings ON public.product_pairings;
DROP POLICY owners_update_pairings ON public.product_pairings;
DROP POLICY owners_delete_pairings ON public.product_pairings;
DROP POLICY read_reviews ON public.reviews;
DROP POLICY owners_insert_reviews ON public.reviews;
DROP POLICY owners_update_reviews ON public.reviews;
DROP POLICY owners_delete_reviews ON public.reviews;
DROP POLICY read_staff ON public.staff_members;
DROP POLICY owners_insert_staff ON public.staff_members;
DROP POLICY owners_update_staff ON public.staff_members;
DROP POLICY owners_delete_staff ON public.staff_members;
DROP POLICY read_drivers ON public.drivers;
DROP POLICY owners_insert_drivers ON public.drivers;
DROP POLICY owners_update_drivers ON public.drivers;
DROP POLICY owners_delete_drivers ON public.drivers;
DROP POLICY read_orders_staff ON public.orders;
DROP POLICY owners_insert_orders ON public.orders;
DROP POLICY owners_update_orders ON public.orders;
DROP POLICY owners_delete_orders ON public.orders;
DROP POLICY owners_read_own_restaurants ON public.restaurants;
CREATE POLICY owners_manage_categories ON public.categories AS PERMISSIVE FOR ALL TO public USING (user_owns_restaurant(restaurant_id));
CREATE POLICY public_read_active_categories ON public.categories AS PERMISSIVE FOR SELECT TO public USING ((is_active = true));
CREATE POLICY driver_read_own_row ON public.drivers AS PERMISSIVE FOR SELECT TO public USING ((auth_user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY drivers_restaurant_owner ON public.drivers AS PERMISSIVE FOR ALL TO public USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_manage_modifier_groups ON public.modifier_groups AS PERMISSIVE FOR ALL TO public USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = modifier_groups.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY public_read_modifier_groups ON public.modifier_groups AS PERMISSIVE FOR SELECT TO public USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = modifier_groups.product_id) AND (p.is_active = true)))));
CREATE POLICY owners_manage_modifier_options ON public.modifier_options AS PERMISSIVE FOR ALL TO public USING ((EXISTS ( SELECT 1
   FROM (modifier_groups mg
     JOIN products p ON ((p.id = mg.product_id)))
  WHERE ((mg.id = modifier_options.group_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY public_read_modifier_options ON public.modifier_options AS PERMISSIVE FOR SELECT TO public USING ((EXISTS ( SELECT 1
   FROM (modifier_groups mg
     JOIN products p ON ((p.id = mg.product_id)))
  WHERE ((mg.id = modifier_options.group_id) AND (p.is_active = true)))));
CREATE POLICY driver_read_assigned_orders ON public.orders AS PERMISSIVE FOR SELECT TO public USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_manage_orders ON public.orders AS PERMISSIVE FOR ALL TO public USING (user_owns_restaurant(restaurant_id));
CREATE POLICY public_read_own_order ON public.orders AS PERMISSIVE FOR SELECT TO anon USING (((id)::text = ((( SELECT current_setting('request.headers'::text, true) AS current_setting))::json ->> 'x-order-id'::text)));
CREATE POLICY owners_manage_extras ON public.product_extras AS PERMISSIVE FOR ALL TO public USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_extras.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY public_read_extras ON public.product_extras AS PERMISSIVE FOR SELECT TO public USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_extras.product_id) AND (p.is_active = true)))));
CREATE POLICY owners_manage_pairings ON public.product_pairings AS PERMISSIVE FOR ALL TO public USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid))))) WITH CHECK ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_manage_variants ON public.product_variants AS PERMISSIVE FOR ALL TO public USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND user_owns_restaurant(p.restaurant_id)))));
CREATE POLICY public_read_variants ON public.product_variants AS PERMISSIVE FOR SELECT TO public USING ((EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND (p.is_active = true)))));
CREATE POLICY owners_manage_products ON public.products AS PERMISSIVE FOR ALL TO public USING (user_owns_restaurant(restaurant_id));
CREATE POLICY public_read_active_products ON public.products AS PERMISSIVE FOR SELECT TO public USING ((is_active = true));
CREATE POLICY owners_read_own_restaurants ON public.restaurants AS PERMISSIVE FOR SELECT TO public USING ((owner_user_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY anyone_read_visible_reviews ON public.reviews AS PERMISSIVE FOR SELECT TO public USING ((is_visible = true));
CREATE POLICY owners_manage_reviews ON public.reviews AS PERMISSIVE FOR ALL TO public USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY owners_manage_staff ON public.staff_members AS PERMISSIVE FOR ALL TO public USING ((restaurant_id IN ( SELECT restaurants.id
   FROM restaurants
  WHERE (restaurants.owner_user_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY staff_read_own ON public.staff_members AS PERMISSIVE FOR SELECT TO public USING ((user_id = ( SELECT auth.uid() AS uid)));
COMMIT;
