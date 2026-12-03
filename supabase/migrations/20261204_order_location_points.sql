-- Historial de ubicaciones del repartidor por pedido (app nativa).
--
-- order_location_latest guarda solo el último punto (lo que ve el cliente).
-- Esta tabla guarda TODOS los puntos que manda la app mientras el pedido está
-- en camino, para medir cortes del GPS con el teléfono bloqueado y, más
-- adelante, mostrar el recorrido real de una entrega.
--
-- Solo la escribe/lee el service role (RLS activo sin políticas).
-- (order_id, recorded_at) único: el teléfono reintenta lotes y no deben duplicarse.

CREATE TABLE IF NOT EXISTS public.order_location_points (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  accuracy double precision,
  recorded_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_location_points_order_recorded_key UNIQUE (order_id, recorded_at)
);

ALTER TABLE public.order_location_points ENABLE ROW LEVEL SECURITY;
