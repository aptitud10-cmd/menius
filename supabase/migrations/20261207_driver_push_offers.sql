-- 20261207_driver_push_offers.sql
-- "Te asignaron": cuando el Counter le asigna un pedido a un repartidor del
-- equipo, a su app le SUENA una notificación con Aceptar / No puedo.
--
--  · driver_push_tokens: el token de Expo de cada teléfono vinculado. Solo lo
--    lee/escribe el servidor (service role): RLS activada y SIN políticas.
--    Un teléfono = un token; si el teléfono se vincula a otro repartidor, la
--    fila se reasigna (expo_token es único).
--  · orders.driver_offered_at: el aviso le LLEGÓ (Expo lo aceptó). Solo con
--    esto la app muestra "Te asignaron" y el Counter "Esperando que acepte";
--    sin aviso (sin app, versión vieja, QR web) se sigue como antes.
--  · orders.driver_accepted_at: el repartidor tocó "Aceptar".
--  · orders.driver_declined_at / driver_declined_name: tocó "No puedo". El
--    pedido queda sin repartidor y el Counter muestra "<nombre> no puede".
--    Se limpian al asignar otra vez.
-- Columnas nuevas y nulas + tabla nueva: no cambian nada de lo que ya existe.

CREATE TABLE IF NOT EXISTS public.driver_push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  expo_token text NOT NULL UNIQUE CHECK (char_length(expo_token) <= 200),
  platform text NOT NULL CHECK (platform = ANY (ARRAY['android'::text, 'ios'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS driver_push_tokens_driver_id_idx
  ON public.driver_push_tokens (driver_id);

ALTER TABLE public.driver_push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_push_tokens FROM anon, authenticated;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS driver_offered_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS driver_accepted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS driver_declined_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS driver_declined_name text;
