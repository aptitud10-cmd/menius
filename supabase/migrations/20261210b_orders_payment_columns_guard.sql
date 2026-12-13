-- Las columnas de pago de un pedido las escribe SOLO el servidor (service role).
-- La policy owners_manage_orders da al dueño UPDATE/INSERT sobre sus pedidos, y
-- con eso podía apuntar un pedido suyo al cobro de otro restaurante
-- (stripe_account_id + payment_intent_id) o marcarlo pagado. Ningún código del
-- panel escribe estas columnas con la sesión del dueño (verificado 2026-12-10).
-- Trigger en vez de grants por columna: orders tiene decenas de columnas que el
-- panel sí edita y un grant por columna obligaría a listarlas todas.

create or replace function public.guard_order_payment_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.stripe_account_id is not null
       or coalesce(new.payment_intent_id, '') <> ''  -- default de la columna: ''
       or coalesce(new.payment_status, 'pending') <> 'pending' then
      raise exception 'payment columns are server-only' using errcode = '42501';
    end if;
  elsif new.stripe_account_id is distinct from old.stripe_account_id
     or new.payment_intent_id is distinct from old.payment_intent_id
     or new.payment_status is distinct from old.payment_status then
    raise exception 'payment columns are server-only' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_payment_columns_guard on public.orders;
create trigger orders_payment_columns_guard
  before insert or update on public.orders
  for each row execute function public.guard_order_payment_columns();
