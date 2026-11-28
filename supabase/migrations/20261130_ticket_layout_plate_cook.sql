-- Dos formatos nuevos de ticket para los grupos de opciones (Pedro 2026-11-28):
--   'plate' → va en su propio plato: ticket, Counter y cocina lo muestran como artículo
--             aparte ("1 Side of Bacon"), igual que si se pidiera suelto.
--   'cook'  → cocción de una carne: "Side of Bacon : Crispy"; la estándar (Regular) no se escribe.
-- Ver src/lib/modifier-lines.ts. Solo amplía el check; no cambia datos.
alter table public.modifier_groups drop constraint if exists modifier_groups_ticket_layout_check;
alter table public.modifier_groups
  add constraint modifier_groups_ticket_layout_check
  check (ticket_layout in ('line', 'indent', 'inline', 'plate', 'cook'));
