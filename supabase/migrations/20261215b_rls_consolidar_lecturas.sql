-- Une las políticas RLS permisivas duplicadas (aviso multiple_permissive_policies
-- del linter de Supabase, 67 avisos en 12 tablas, mantenimiento de dic-2026).
--
-- Postgres ya combina con OR las políticas permisivas de la misma acción, así que
-- esto NO cambia quién ve o escribe qué: cada tabla queda con UNA política por
-- acción y rol, con el OR escrito a mano.
--   * La política "owners_manage_*" (FOR ALL) se parte en INSERT / UPDATE / DELETE
--     con la misma expresión (en FOR ALL sin WITH CHECK, el USING hace de check).
--   * Su parte de lectura se une con la lectura pública en una sola SELECT.
--   * restaurants tiene una lectura solo para anon (por slug). Ahí la del dueño
--     pasa a TO authenticated: para anon siempre daba falso (auth.uid() es null).
--   * orders: la lectura de dueño/repartidor pasa a TO authenticated y se borra
--     public_read_own_order (muerta; ver la sección orders).
-- Funciones user_owns_restaurant / get_product_cooccurrences: sin cambios (anon
-- conserva EXECUTE; lo necesitan estas políticas y la tienda).

BEGIN;

-- ── categories ──────────────────────────────────────────────────────────────
DROP POLICY owners_manage_categories ON public.categories;
DROP POLICY public_read_active_categories ON public.categories;
CREATE POLICY read_categories ON public.categories FOR SELECT
  USING (is_active = true OR public.user_owns_restaurant(restaurant_id));
CREATE POLICY owners_insert_categories ON public.categories FOR INSERT
  WITH CHECK (public.user_owns_restaurant(restaurant_id));
CREATE POLICY owners_update_categories ON public.categories FOR UPDATE
  USING (public.user_owns_restaurant(restaurant_id))
  WITH CHECK (public.user_owns_restaurant(restaurant_id));
CREATE POLICY owners_delete_categories ON public.categories FOR DELETE
  USING (public.user_owns_restaurant(restaurant_id));

-- ── products ────────────────────────────────────────────────────────────────
DROP POLICY owners_manage_products ON public.products;
DROP POLICY public_read_active_products ON public.products;
CREATE POLICY read_products ON public.products FOR SELECT
  USING (is_active = true OR public.user_owns_restaurant(restaurant_id));
CREATE POLICY owners_insert_products ON public.products FOR INSERT
  WITH CHECK (public.user_owns_restaurant(restaurant_id));
CREATE POLICY owners_update_products ON public.products FOR UPDATE
  USING (public.user_owns_restaurant(restaurant_id))
  WITH CHECK (public.user_owns_restaurant(restaurant_id));
CREATE POLICY owners_delete_products ON public.products FOR DELETE
  USING (public.user_owns_restaurant(restaurant_id));

-- ── modifier_groups ─────────────────────────────────────────────────────────
DROP POLICY owners_manage_modifier_groups ON public.modifier_groups;
DROP POLICY public_read_modifier_groups ON public.modifier_groups;
CREATE POLICY read_modifier_groups ON public.modifier_groups FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = modifier_groups.product_id
                   AND (p.is_active = true OR public.user_owns_restaurant(p.restaurant_id))));
CREATE POLICY owners_insert_modifier_groups ON public.modifier_groups FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p
                      WHERE p.id = modifier_groups.product_id AND public.user_owns_restaurant(p.restaurant_id)));
CREATE POLICY owners_update_modifier_groups ON public.modifier_groups FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = modifier_groups.product_id AND public.user_owns_restaurant(p.restaurant_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p
                      WHERE p.id = modifier_groups.product_id AND public.user_owns_restaurant(p.restaurant_id)));
CREATE POLICY owners_delete_modifier_groups ON public.modifier_groups FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = modifier_groups.product_id AND public.user_owns_restaurant(p.restaurant_id)));

-- ── modifier_options ────────────────────────────────────────────────────────
DROP POLICY owners_manage_modifier_options ON public.modifier_options;
DROP POLICY public_read_modifier_options ON public.modifier_options;
CREATE POLICY read_modifier_options ON public.modifier_options FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.modifier_groups mg JOIN public.products p ON p.id = mg.product_id
                 WHERE mg.id = modifier_options.group_id
                   AND (p.is_active = true OR public.user_owns_restaurant(p.restaurant_id))));
CREATE POLICY owners_insert_modifier_options ON public.modifier_options FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.modifier_groups mg JOIN public.products p ON p.id = mg.product_id
                      WHERE mg.id = modifier_options.group_id AND public.user_owns_restaurant(p.restaurant_id)));
CREATE POLICY owners_update_modifier_options ON public.modifier_options FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.modifier_groups mg JOIN public.products p ON p.id = mg.product_id
                 WHERE mg.id = modifier_options.group_id AND public.user_owns_restaurant(p.restaurant_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.modifier_groups mg JOIN public.products p ON p.id = mg.product_id
                      WHERE mg.id = modifier_options.group_id AND public.user_owns_restaurant(p.restaurant_id)));
CREATE POLICY owners_delete_modifier_options ON public.modifier_options FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.modifier_groups mg JOIN public.products p ON p.id = mg.product_id
                 WHERE mg.id = modifier_options.group_id AND public.user_owns_restaurant(p.restaurant_id)));

-- ── product_extras ──────────────────────────────────────────────────────────
DROP POLICY owners_manage_extras ON public.product_extras;
DROP POLICY public_read_extras ON public.product_extras;
CREATE POLICY read_extras ON public.product_extras FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = product_extras.product_id
                   AND (p.is_active = true OR public.user_owns_restaurant(p.restaurant_id))));
CREATE POLICY owners_insert_extras ON public.product_extras FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p
                      WHERE p.id = product_extras.product_id AND public.user_owns_restaurant(p.restaurant_id)));
CREATE POLICY owners_update_extras ON public.product_extras FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = product_extras.product_id AND public.user_owns_restaurant(p.restaurant_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p
                      WHERE p.id = product_extras.product_id AND public.user_owns_restaurant(p.restaurant_id)));
CREATE POLICY owners_delete_extras ON public.product_extras FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = product_extras.product_id AND public.user_owns_restaurant(p.restaurant_id)));

-- ── product_variants ────────────────────────────────────────────────────────
DROP POLICY owners_manage_variants ON public.product_variants;
DROP POLICY public_read_variants ON public.product_variants;
CREATE POLICY read_variants ON public.product_variants FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = product_variants.product_id
                   AND (p.is_active = true OR public.user_owns_restaurant(p.restaurant_id))));
CREATE POLICY owners_insert_variants ON public.product_variants FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p
                      WHERE p.id = product_variants.product_id AND public.user_owns_restaurant(p.restaurant_id)));
CREATE POLICY owners_update_variants ON public.product_variants FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = product_variants.product_id AND public.user_owns_restaurant(p.restaurant_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p
                      WHERE p.id = product_variants.product_id AND public.user_owns_restaurant(p.restaurant_id)));
CREATE POLICY owners_delete_variants ON public.product_variants FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.products p
                 WHERE p.id = product_variants.product_id AND public.user_owns_restaurant(p.restaurant_id)));

-- ── product_pairings (la lectura ya era pública para todos: true) ───────────
DROP POLICY owners_manage_pairings ON public.product_pairings;
-- public_read_pairings (SELECT USING true) se queda tal cual.
CREATE POLICY owners_insert_pairings ON public.product_pairings FOR INSERT
  WITH CHECK (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_update_pairings ON public.product_pairings FOR UPDATE
  USING (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())))
  WITH CHECK (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_delete_pairings ON public.product_pairings FOR DELETE
  USING (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));

-- ── reviews ─────────────────────────────────────────────────────────────────
DROP POLICY owners_manage_reviews ON public.reviews;
DROP POLICY anyone_read_visible_reviews ON public.reviews;
CREATE POLICY read_reviews ON public.reviews FOR SELECT
  USING (is_visible = true
         OR restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_insert_reviews ON public.reviews FOR INSERT
  WITH CHECK (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_update_reviews ON public.reviews FOR UPDATE
  USING (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())))
  WITH CHECK (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_delete_reviews ON public.reviews FOR DELETE
  USING (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));

-- ── staff_members ───────────────────────────────────────────────────────────
DROP POLICY owners_manage_staff ON public.staff_members;
DROP POLICY staff_read_own ON public.staff_members;
CREATE POLICY read_staff ON public.staff_members FOR SELECT
  USING (user_id = (SELECT auth.uid())
         OR restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_insert_staff ON public.staff_members FOR INSERT
  WITH CHECK (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_update_staff ON public.staff_members FOR UPDATE
  USING (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())))
  WITH CHECK (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_delete_staff ON public.staff_members FOR DELETE
  USING (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));

-- ── drivers ─────────────────────────────────────────────────────────────────
DROP POLICY drivers_restaurant_owner ON public.drivers;
DROP POLICY driver_read_own_row ON public.drivers;
CREATE POLICY read_drivers ON public.drivers FOR SELECT
  USING (auth_user_id = (SELECT auth.uid())
         OR restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_insert_drivers ON public.drivers FOR INSERT
  WITH CHECK (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_update_drivers ON public.drivers FOR UPDATE
  USING (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())))
  WITH CHECK (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));
CREATE POLICY owners_delete_drivers ON public.drivers FOR DELETE
  USING (restaurant_id IN (SELECT r.id FROM public.restaurants r WHERE r.owner_user_id = (SELECT auth.uid())));

-- ── orders ──────────────────────────────────────────────────────────────────
-- authenticated: dueño del restaurante o repartidor asignado.
-- public_read_own_order (anon por header x-order-id) SE BORRA: nunca funcionó
-- (para resolver el SELECT, Postgres evaluaba también las otras dos políticas,
-- que tocan drivers/restaurants sin grant para anon → 42501) y ningún código
-- manda ese header (ver supabase/security.sql). Al unir las políticas dejaría de
-- fallar y abriría la lectura de un pedido entero (con datos del cliente) a quien
-- tenga su UUID. El seguimiento real va por /api/order-track con customer_token.
-- Para anon el resultado no cambia: antes error, ahora 0 filas.
DROP POLICY owners_manage_orders ON public.orders;
DROP POLICY driver_read_assigned_orders ON public.orders;
DROP POLICY public_read_own_order ON public.orders;
CREATE POLICY read_orders_staff ON public.orders FOR SELECT TO authenticated
  USING (public.user_owns_restaurant(restaurant_id)
         OR driver_id IN (SELECT d.id FROM public.drivers d WHERE d.auth_user_id = (SELECT auth.uid())));
CREATE POLICY owners_insert_orders ON public.orders FOR INSERT
  WITH CHECK (public.user_owns_restaurant(restaurant_id));
CREATE POLICY owners_update_orders ON public.orders FOR UPDATE
  USING (public.user_owns_restaurant(restaurant_id))
  WITH CHECK (public.user_owns_restaurant(restaurant_id));
CREATE POLICY owners_delete_orders ON public.orders FOR DELETE
  USING (public.user_owns_restaurant(restaurant_id));

-- ── restaurants ─────────────────────────────────────────────────────────────
-- anon: public_read_restaurant_by_slug (TO anon, true) sin cambios.
-- La lectura del dueño pasa a TO authenticated (para anon daba siempre falso).
DROP POLICY owners_read_own_restaurants ON public.restaurants;
CREATE POLICY owners_read_own_restaurants ON public.restaurants FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));

COMMIT;
