-- Hora prometida exacta al segundo: aceptación (prepared_at) + estimated_ready_minutes + estos segundos.
-- "+5 min" con el pedido atrasado deja la hora a 5 min exactos del toque; los minutos enteros
-- solos la dejaban hasta 30 s antes o después. Correos, Wallet y tickets siguen con los minutos.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS eta_offset_seconds smallint NOT NULL DEFAULT 0
  CONSTRAINT orders_eta_offset_seconds_range CHECK (eta_offset_seconds BETWEEN -30 AND 30);
