-- Registro de cada devolución de plata hecha desde MENIUS (reembolsos 2026-12-17).
--
-- Antes solo quedaba orders.refunded_amount (cuánto, en total): no se sabía por
-- qué, quién ni cuándo. Con esto el dueño ve cada devolución en el historial
-- del pedido y, si el cliente abre una disputa con su banco, tiene la prueba.
--
-- kind:   cancel  = se canceló el pedido y se devolvió todo
--         partial = se devolvió una parte o se reembolsó un pedido ya entregado
-- reason: código de lib/orders/refund-reasons.ts, o lo que se escribió en "Otro".
-- via:    counter = Counter con la cuenta del dueño · tablet = tablet vinculada con PIN
-- items:  platos elegidos [{ id, name, qty, amount }] (null si fue un monto libre).
--
-- Solo el servidor la lee y la escribe (service role), como restaurant_panel_pins.
-- request_id: el id de cada intento de la pantalla. Si se pierde la respuesta
-- (wifi) y se reintenta, el servidor ve que ya se hizo y no devuelve otra vez.
-- stripe_refund_id único: dos tablets que mandan lo mismo a la vez reciben el
-- mismo reembolso de Stripe y queda UNA fila (y un solo correo).
-- Sin esta tabla, la devolución por plato no se permite (no se podría saber
-- qué plato ya se devolvió); cancelar y los montos libres siguen funcionando.

create table if not exists public.order_refunds (
  id               uuid primary key default gen_random_uuid(),
  restaurant_id    uuid not null references public.restaurants(id) on delete cascade,
  order_id         uuid not null references public.orders(id) on delete cascade,
  kind             text not null check (kind in ('cancel', 'partial')),
  amount           numeric(10,2) not null check (amount > 0),
  reason           text not null,
  note             text,
  items            jsonb,
  via              text not null check (via in ('counter', 'tablet')),
  stripe_refund_id text,
  request_id       text,
  created_at       timestamptz not null default now()
);

create index if not exists order_refunds_order_idx
  on public.order_refunds (order_id, created_at);
create index if not exists order_refunds_restaurant_idx
  on public.order_refunds (restaurant_id, created_at desc);

create unique index if not exists order_refunds_request_uq
  on public.order_refunds (order_id, request_id) where request_id is not null;
create unique index if not exists order_refunds_stripe_uq
  on public.order_refunds (stripe_refund_id) where stripe_refund_id is not null;

alter table public.order_refunds enable row level security;
revoke all on public.order_refunds from anon, authenticated;
