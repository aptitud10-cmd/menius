-- Direct charges (Accounts v2): cada pago vive en la cuenta Stripe del restaurante.
-- Guardamos en el pedido qué cuenta lo cobró, para reembolsos y contracargos
-- aunque el restaurante cambie de cuenta después.
-- Aplicada en prod 2026-12-10 (OK de Pedro).
alter table public.orders add column if not exists stripe_account_id text;
comment on column public.orders.stripe_account_id is 'Cuenta Stripe (direct charge) que cobró el pedido; se usa para reembolsos y contracargos.';
