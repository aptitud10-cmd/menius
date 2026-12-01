-- Aviso mínimo por categoría (catering: "pedir con 48 h de anticipación").
-- null o 0 = sin aviso. El checkout y /api/orders exigen scheduled_for >= ahora + N horas
-- cuando el carrito trae un plato de una categoría con aviso.
alter table public.categories
  add column if not exists min_notice_hours integer
  check (min_notice_hours is null or (min_notice_hours >= 0 and min_notice_hours <= 720));
