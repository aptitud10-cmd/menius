-- Impresión CloudPRNT: nuevo tipo de trabajo 'qr' = hoja con el QR de la
-- tienda, que se pide desde el Counter ("Imprimir QR para pedir").
-- Sin pedido asociado (order_id null), como el ticket de prueba.
-- El nombre del constraint es el que generó el CREATE TABLE (verificado en prod).

alter table public.print_jobs drop constraint if exists print_jobs_kind_check;
alter table public.print_jobs add constraint print_jobs_kind_check
  check (kind in ('order', 'reprint', 'test', 'qr'));
