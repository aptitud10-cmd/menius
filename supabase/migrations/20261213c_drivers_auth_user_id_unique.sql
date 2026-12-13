-- Cada repartidor tiene su propia cuenta de Auth (driver-<id>@drivers.menius.app,
-- lib/driver-session.ts) y todas las rutas /api/driver/* lo buscan por
-- auth_user_id con .maybeSingle(): la relación ya es 1 a 1 en el código.
-- El índice pasa a unique para que la base lo garantice (auditoría 2026-12-13).
create unique index if not exists drivers_auth_user_id_uniq
  on public.drivers (auth_user_id)
  where auth_user_id is not null;

drop index if exists public.drivers_auth_user_id_idx;
