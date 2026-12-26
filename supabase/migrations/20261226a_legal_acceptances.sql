-- Constancia de lo que acepta cada dueño (2026-12-26): términos y privacidad al
-- crear su restaurante, y permiso para las llamadas grabadas de aviso.
-- Solo se agregan filas. Sin llaves foráneas a propósito: borrar la cuenta borra el
-- restaurante en cascada, y la prueba de que hubo permiso tiene que quedar.
create table if not exists public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  restaurant_id uuid not null,
  document text not null check (document in ('terms', 'privacy', 'alert_call')),
  version text not null,
  locale text not null check (locale in ('es', 'en')),
  phone text,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists legal_acceptances_restaurant_idx
  on public.legal_acceptances (restaurant_id, document, created_at desc);

-- Solo el servidor (service role) lee y escribe.
alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from anon, authenticated;
