-- Último aviso por email que recibió el dueño sobre su cuenta de Stripe
-- (#12 de las pruebas de pagos): 'active' | 'due:<campos>' | 'review' | 'rejected'.
-- El webhook de Connect lo compara con el estado nuevo para no mandar el mismo
-- email cada vez que Stripe repite account.updated.
ALTER TABLE public.restaurants ADD COLUMN IF NOT EXISTS stripe_connect_notified text;

-- Las cuentas que ya cobran no reciben un "ya puedes cobrar" de sorpresa.
UPDATE public.restaurants
SET stripe_connect_notified = 'active'
WHERE stripe_onboarding_complete = true
  AND stripe_connect_notified IS NULL;

-- MENIUS enciende el pago en línea solo la PRIMERA vez que Stripe aprueba
-- (tag stripe_online_auto). Las cuentas que ya cobraban quedan marcadas: si su
-- dueño apagó las tarjetas a propósito, no se le vuelven a encender.
UPDATE public.restaurants
SET tags = tags || '["stripe_online_auto"]'::jsonb
WHERE stripe_onboarding_complete = true
  AND NOT (tags ? 'stripe_online_auto');
