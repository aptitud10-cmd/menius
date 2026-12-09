-- Apple Wallet: qué iPhone tiene el pase de qué pedido (2026-12-09).
-- Apple llama a /api/wallet/v1/... cuando el cliente agrega o borra el pase;
-- guardamos el push token para avisarle al iPhone cuando cambia el estado.
-- Solo la usa el servidor (service role): RLS activado y sin políticas.
create table if not exists public.wallet_pass_registrations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  device_library_id text not null,
  push_token text not null,
  pass_type_id text not null,
  -- Última vez que el pase cambió (la usa "passesUpdatedSince" de Apple).
  pass_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (device_library_id, pass_type_id, order_id)
);

create index if not exists wallet_pass_registrations_order_id_idx
  on public.wallet_pass_registrations (order_id);

alter table public.wallet_pass_registrations enable row level security;
revoke all on table public.wallet_pass_registrations from anon, authenticated;
