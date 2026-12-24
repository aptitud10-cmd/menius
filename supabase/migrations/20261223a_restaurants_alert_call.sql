-- Llamada automática de aviso por restaurante (2026-12-23).
-- Hasta hoy el teléfono era uno solo, en Vercel (ALERT_CALL_TO, fase de prueba).
-- Ahora cada restaurante pone el suyo en Ajustes → Notificaciones.
-- Solo números de EE. UU./Canadá en formato +1XXXXXXXXXX (el mensaje es en inglés).
alter table public.restaurants
  add column if not exists alert_call_phone text,
  add column if not exists alert_call_enabled boolean not null default false;

alter table public.restaurants
  drop constraint if exists restaurants_alert_call_phone_format;
alter table public.restaurants
  add constraint restaurants_alert_call_phone_format
  check (alert_call_phone is null or alert_call_phone ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$');

-- El dueño los guarda desde el panel con su sesión (ver 20261110f).
grant update (alert_call_phone, alert_call_enabled) on public.restaurants to authenticated;
