-- Tanda 2 "vista nueva de Uber" (2026-12-12).
--
-- special_hours: días puntuales (feriados) que mandan sobre el horario semanal.
--   { "2026-12-25": { "closed": true, "label": "Navidad" },
--     "2026-12-24": { "open": "07:00", "close": "16:00" } }
--   Clave = fecha local del restaurante (YYYY-MM-DD); valor = mismo formato que
--   un día de operating_hours (+ label opcional).
--
-- orders_paused_reason: por qué está pausada la tienda. null = pausa a mano (o
--   ninguna); 'missed_order' = la pausó el cron order-timeouts porque un pedido
--   se canceló sin que nadie lo aceptara. El Counter lo muestra y "Volver a
--   recibir" lo limpia.

alter table public.restaurants
  add column if not exists special_hours jsonb,
  add column if not exists orders_paused_reason text;

alter table public.restaurants
  drop constraint if exists restaurants_orders_paused_reason_check;
alter table public.restaurants
  add constraint restaurants_orders_paused_reason_check
  check (orders_paused_reason is null or orders_paused_reason in ('missed_order'));

-- El dueño (y la tablet con PIN) edita los días especiales desde Ajustes, y el
-- Counter limpia el motivo al reanudar: mismo criterio que 20261110f.
grant update (special_hours, orders_paused_reason) on public.restaurants to authenticated;
