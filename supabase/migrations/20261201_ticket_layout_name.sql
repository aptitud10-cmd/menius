-- Formato de ticket 'name' (Pedro 2026-11-28): la opción elegida pasa a ser el nombre del
-- artículo en el ticket, el Counter y la cocina. "Sodas — Pepsi, Sprite & more" + Orange Soda
-- → "1 Orange Soda"; con plantilla "{option} Milk Shake" → "1 Chocolate Milk Shake".
-- Ver src/lib/modifier-lines.ts. Solo amplía el check; no cambia datos.
alter table public.modifier_groups drop constraint if exists modifier_groups_ticket_layout_check;
alter table public.modifier_groups
  add constraint modifier_groups_ticket_layout_check
  check (ticket_layout in ('line', 'indent', 'inline', 'plate', 'cook', 'name'));
