-- "Se pide junto con": la función la llama el menú público con la anon key,
-- así que no puede devolver cuántos pedidos hubo de cada par (volumen de
-- ventas del restaurante a la vista de cualquiera). Devuelve el puesto en el
-- ranking (1 = el que más se pide junto) y tope de 20 filas por llamada.
-- Misma firma y mismo tipo de retorno: el cliente (MenuShell) solo usa el
-- orden de product_id y no cambia. Los permisos de anon se mantienen a
-- propósito (ver 20261213b).
CREATE OR REPLACE FUNCTION public.get_product_cooccurrences(
  p_product_id uuid,
  p_restaurant_id uuid,
  p_limit integer DEFAULT 8
)
RETURNS TABLE(product_id uuid, score bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT ranked.product_id, ranked.score
  FROM (
    SELECT
      oi2.product_id,
      ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC, oi2.product_id) AS score
    FROM order_items  oi1
    JOIN order_items  oi2  ON oi2.order_id = oi1.order_id
                          AND oi2.product_id <> oi1.product_id
    JOIN orders       o    ON o.id = oi1.order_id
                          AND o.restaurant_id = p_restaurant_id
                          AND o.status IN ('delivered', 'ready', 'completed')
    WHERE oi1.product_id = p_product_id
    GROUP BY oi2.product_id
  ) ranked
  ORDER BY ranked.score
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 8), 0), 20);
$function$;
