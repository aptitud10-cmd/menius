-- Hora del cobro online de un pedido (webhooks Stripe / MercadoPago / Wompi).
-- El Counter y el seguimiento del cliente cuentan "hace N min" desde la llegada
-- al local: paid_at si se pagó online, si no created_at. Un pago reintentado
-- 25 min después mostraba "hace 26 min" recién llegado (pruebas de pagos, #8).
-- Nullable y sin default: los pedidos en efectivo y los viejos quedan en NULL.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_at timestamptz;
