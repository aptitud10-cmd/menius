-- 20261206_driver_issue_proof.sql
-- Página del repartidor (Tanda 2):
--  · driver_issue: lo que el repartidor eligió en "Problema" — el Counter lo ve
--    al instante. 'failed' = "No pude entregar" (vuelve con la bolsa; además
--    marca delivery_failed_at, que ya usan la ruta y el reporte de la mañana).
--  · delivery_proof: cómo se entregó — 'photo' (foto en la puerta) o 'hand'
--    (en la mano). Si el cliente dice "no me llegó", el restaurante lo ve.
-- Columnas nuevas y nulas: no cambian nada de lo que ya existe.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS driver_issue text
    CHECK (driver_issue = ANY (ARRAY['no_answer'::text, 'cant_find'::text, 'skipped'::text, 'failed'::text])),
  ADD COLUMN IF NOT EXISTS driver_issue_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS delivery_proof text
    CHECK (delivery_proof = ANY (ARRAY['photo'::text, 'hand'::text]));
