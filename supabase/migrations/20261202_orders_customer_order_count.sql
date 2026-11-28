-- "New customer" / "19 orders" en la tablet (Pedro 2026-11-28, como Uber).
-- La tablet no puede leer la tabla customers (policy customers_no_locked_tablet), así que
-- el dato viaja en el pedido: cuántos pedidos lleva el cliente en el restaurante contando
-- este (1 = cliente nuevo). Lo calcula el mismo trigger que ya vincula el pedido al cliente.
-- Los cancelados no cuentan. NULL = sin teléfono ni email (no se sabe quién es).

alter table public.orders add column if not exists customer_order_count integer;

create or replace function public.link_order_to_customer()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_customer_id uuid;
begin
  -- Only process if we have at least a phone or email
  if (new.customer_phone is null or new.customer_phone = '') and
     (new.customer_email is null or new.customer_email = '') then
    return new;
  end if;

  -- Upsert customer and get their id
  v_customer_id := public.upsert_customer_from_order(
    new.restaurant_id,
    coalesce(new.customer_name, ''),
    coalesce(new.customer_email, ''),
    coalesce(new.customer_phone, ''),
    coalesce(new.delivery_address, ''),
    coalesce(new.total, 0)
  );

  -- Stamp the FK on the order
  if v_customer_id is not null then
    new.customer_id := v_customer_id;
    -- Pedidos anteriores de este cliente en este restaurante (sin cancelados) + este.
    new.customer_order_count := 1 + (
      select count(*) from public.orders o
      where o.customer_id = v_customer_id
        and o.restaurant_id = new.restaurant_id
        and o.status <> 'cancelled'
    );
  end if;

  return new;
end;
$function$;

-- Pedidos que ya existen: su número dentro de los pedidos de ese cliente.
update public.orders o set customer_order_count = x.n
from (
  select id, row_number() over (partition by restaurant_id, customer_id order by created_at) as n
  from public.orders
  where customer_id is not null and status <> 'cancelled'
) x
where x.id = o.id and o.customer_order_count is distinct from x.n;
