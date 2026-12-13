-- App MENIUS de clientes: qué teléfono sigue qué pedido (2026-12-11).
-- La app se suscribe a UN pedido con la llave del cliente (customer_token),
-- igual que el web push (push_subscriptions). Reemplaza el envío por número de
-- teléfono (app_devices.phone), que no se verifica: cualquiera podía registrar
-- el número de otro y recibir sus avisos con el enlace al seguimiento.
-- Solo la usa el servidor (service role): RLS activado y sin políticas.
create table if not exists public.app_order_push (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  expo_push_token text not null,
  platform text not null default 'unknown',
  created_at timestamptz not null default now(),
  unique (order_id, expo_push_token)
);

create index if not exists app_order_push_order_id_idx
  on public.app_order_push (order_id);

alter table public.app_order_push enable row level security;
revoke all on table public.app_order_push from anon, authenticated;
