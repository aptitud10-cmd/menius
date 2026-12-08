-- 20261208_driver_app_uber.sql
-- App del repartidor, maquetas 13-32 (aprobadas por Pedro 2026-12-08).
-- Solo columnas nuevas y nulas + tablas nuevas: no cambia nada de lo que ya existe.
--
--  1. driver_push_tokens.locale: idioma del teléfono del repartidor ('es'|'en').
--     Los avisos "Te asignaron" / "Está listo" salen en su idioma.
--  2. orders.driver_failure_detail: el motivo de "No pude entregar" (no apareció,
--     dirección mal, no lo quiso, se dañó, otro). El Counter lo muestra.
--  3. address_entry_notes: "Nota de entrada" por dirección y por restaurante
--     ("Timbre roto, entrar por el costado"). La ve el próximo repartidor.
--  4. cash_handins: "Rendir el efectivo". El repartidor dice cuánto entregó en
--     caja; el encargado lo confirma (o anota otra cifra) en el Counter.
--  5. driver_alerts: "Emergencia". Aviso al encargado con la ubicación.
--
-- Las tres tablas nuevas las lee y escribe SOLO el servidor (service role):
-- RLS activada y SIN políticas, igual que driver_push_tokens.

-- 1 ─────────────────────────────────────────────────────────────────────────
ALTER TABLE public.driver_push_tokens
  ADD COLUMN IF NOT EXISTS locale text CHECK (locale = ANY (ARRAY['es'::text, 'en'::text]));

-- 2 ─────────────────────────────────────────────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS driver_failure_detail text CHECK (
    driver_failure_detail = ANY (ARRAY['no_show'::text, 'bad_address'::text, 'refused'::text, 'damaged'::text, 'other'::text])
  );

-- 3 ─────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.address_entry_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  -- Dirección normalizada (minúsculas, sin espacios dobles, sin ", USA").
  address_key text NOT NULL CHECK (char_length(address_key) BETWEEN 3 AND 300),
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 280),
  driver_id uuid REFERENCES public.drivers(id) ON DELETE SET NULL,
  driver_name text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, address_key)
);
ALTER TABLE public.address_entry_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.address_entry_notes FROM anon, authenticated;

-- 4 ─────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cash_handins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  collected numeric(10,2) NOT NULL DEFAULT 0 CHECK (collected >= 0),
  tips numeric(10,2) NOT NULL DEFAULT 0 CHECK (tips >= 0),
  currency text NOT NULL DEFAULT 'USD',
  order_ids uuid[] NOT NULL DEFAULT '{}',
  handed_at timestamp with time zone NOT NULL DEFAULT now(),
  confirmed_at timestamp with time zone,
  confirmed_amount numeric(10,2) CHECK (confirmed_amount >= 0),
  confirmed_by text
);
CREATE INDEX IF NOT EXISTS cash_handins_restaurant_idx ON public.cash_handins (restaurant_id, handed_at DESC);
CREATE INDEX IF NOT EXISTS cash_handins_driver_idx ON public.cash_handins (driver_id, handed_at DESC);
ALTER TABLE public.cash_handins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cash_handins FROM anon, authenticated;

-- 5 ─────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.driver_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'emergency' CHECK (kind = ANY (ARRAY['emergency'::text])),
  lat double precision,
  lng double precision,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  acknowledged_at timestamp with time zone,
  acknowledged_by text
);
CREATE INDEX IF NOT EXISTS driver_alerts_restaurant_idx ON public.driver_alerts (restaurant_id, created_at DESC);
ALTER TABLE public.driver_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_alerts FROM anon, authenticated;
