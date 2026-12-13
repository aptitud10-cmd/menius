-- Tanda 3 "vista nueva de Uber" (2026-12-12): "No hay" un plato de un pedido.
--
-- unavailable_items: lo que se quitó del pedido porque no había. Lista en orden:
--   [{ "name": "Western Omelette", "variant": null, "qty": 1, "amount": 14.95,
--      "refund": "card" | "manual" | "none", "at": "2026-12-12T15:04:05Z" }]
--   amount = cuánto bajó el total por ese plato (con su impuesto y descuento).
--   refund: card = Stripe lo devolvió a la tarjeta; manual = pagó por Wompi o
--   Mercado Pago y el restaurante lo devuelve desde su panel; none = no estaba
--   pagado (efectivo / al recibir): el cliente paga menos.
--   El Counter, el seguimiento y el email lo muestran tachado.
--
-- refunded_amount: lo que ya se devolvió a la tarjeta en reembolsos parciales.
--   Un reembolso total después (cancelar) devuelve el resto: Stripe ya lo sabe.
--
-- Escribe solo el servidor con service role (api/tenant/orders/[id]/items/unavailable).
-- orders tiene UPDATE a nivel tabla para authenticated (RLS): las dos columnas
-- entran al candado de columnas de pago (guard_order_payment_columns), igual
-- que payment_status. Mismo cuerpo que en prod + las dos columnas nuevas.

alter table public.orders
  add column if not exists unavailable_items jsonb,
  add column if not exists refunded_amount numeric not null default 0;

create or replace function public.guard_order_payment_columns()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.stripe_account_id is not null
       or coalesce(new.payment_intent_id, '') <> ''
       or coalesce(new.payment_status, 'pending') <> 'pending'
       or coalesce(new.refunded_amount, 0) <> 0
       or new.unavailable_items is not null then
      raise exception 'payment columns are server-only' using errcode = '42501';
    end if;
  elsif new.stripe_account_id is distinct from old.stripe_account_id
     or new.payment_intent_id is distinct from old.payment_intent_id
     or new.payment_status is distinct from old.payment_status
     or new.refunded_amount is distinct from old.refunded_amount
     or new.unavailable_items is distinct from old.unavailable_items then
    raise exception 'payment columns are server-only' using errcode = '42501';
  end if;
  return new;
end;
$function$;

-- Paso final de "No hay": baja montos y anota el plato en UNA sentencia. Dos
-- tablets que quitan platos distintos a la vez ya no se pisan (antes cada una
-- escribía el total que había leído y se perdía un cambio). Aplica diferencias
-- sobre lo que haya en ese momento, no valores leídos antes.
create or replace function public.apply_item_unavailable(
  p_order uuid,
  p_restaurant uuid,
  p_amount numeric,
  p_tax_delta numeric,
  p_discount_delta numeric,
  p_refunded numeric,
  p_entry jsonb
)
returns table (total numeric, tax_amount numeric, discount_amount numeric, refunded_amount numeric)
language sql
set search_path to ''
as $$
  update public.orders o
     set total = greatest(0, round(coalesce(o.total, 0) - p_amount, 2)),
         tax_amount = greatest(0, round(coalesce(o.tax_amount, 0) - p_tax_delta, 2)),
         discount_amount = greatest(0, round(coalesce(o.discount_amount, 0) - p_discount_delta, 2)),
         refunded_amount = round(coalesce(o.refunded_amount, 0) + p_refunded, 2),
         unavailable_items = coalesce(o.unavailable_items, '[]'::jsonb) || jsonb_build_array(p_entry),
         updated_at = now()
   where o.id = p_order and o.restaurant_id = p_restaurant
  returning o.total, o.tax_amount, o.discount_amount, o.refunded_amount;
$$;

-- Solo el servidor (service role) la llama.
revoke all on function public.apply_item_unavailable(uuid, uuid, numeric, numeric, numeric, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.apply_item_unavailable(uuid, uuid, numeric, numeric, numeric, numeric, jsonb) to service_role;
