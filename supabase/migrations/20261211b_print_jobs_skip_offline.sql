-- Cola de impresión: no juntar tickets para impresoras que no están conectadas.
--
-- Problema (2026-12-02): una impresora creada en el panel que nunca se conectó
-- juntó 15 tickets durante una semana (Buccaneer, 25-nov a 1-dic). Si se hubiera
-- conectado, los habría impreso todos de golpe. Lo mismo pasa con una impresora
-- que se apaga a la noche y se prende al otro día.
--
-- Regla 1, en el trigger: un ticket de pedido solo se encola en impresoras con
-- poll en los últimos 10 min. Es la misma ventana que usa la tablet para dejar
-- de imprimir local (CLOUDPRNT_ACTIVE_WINDOW_MS en lib/printing/printer-status.ts):
--   - impresora caída hace <10 min: la tablet NO imprime, el ticket espera en la
--     cola y sale cuando vuelve (corte de red corto);
--   - caída hace >10 min, o nunca conectada: la tablet imprime local, así que el
--     ticket en la nube sería un duplicado que sale tarde → no se encola.
-- Los manuales (reimprimir, prueba, QR) no pasan por acá: los pide una persona.
--
-- Regla 2, en el cron de cada minuto: un job que sigue 'queued' 2 h después de
-- creado se cancela. Ya no le sirve a nadie, y una prueba o reimpresión vieja
-- tampoco tiene que salir días después.
--
-- Solo cambia el WHERE del insert y se agrega una rama al cron; el resto es
-- idéntico a prod (pg_get_functiondef, 2026-12-11).

create or replace function public.enqueue_order_print()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  awaiting_pay boolean := new.payment_method in ('online','wallet')
                          and new.payment_status is distinct from 'paid';
  is_accept boolean := tg_op = 'UPDATE'
                       and old.status = 'pending'
                       and new.status not in ('pending','cancelled');
  is_paid   boolean := tg_op = 'UPDATE'
                       and old.payment_status is distinct from 'paid'
                       and new.payment_status = 'paid'
                       and new.status = 'pending';
  is_create boolean;
  is_cancel boolean := tg_op = 'UPDATE'
                       and new.status = 'cancelled'
                       and old.status is distinct from 'cancelled';
  is_reopen boolean := tg_op = 'UPDATE'
                       and old.status = 'cancelled'
                       and new.status <> 'cancelled';
begin
  is_create := (tg_op = 'INSERT' and not coalesce(awaiting_pay, false)) or is_paid;

  begin
    if is_create or is_accept then
      insert into public.print_jobs
        (restaurant_id, printer_id, order_id, kind, copy_index, not_before)
      select new.restaurant_id, p.id, new.id, 'order', c.i,
             case when is_create then now() + interval '5 seconds' end
      from public.printers p
      cross join lateral generate_series(1, p.copies) as c(i)
      where p.restaurant_id = new.restaurant_id
        and p.is_active
        -- Conectada hace poco (regla 1). null = nunca se conectó.
        and p.last_poll_at > now() - interval '10 minutes'
        and new.order_type = any (p.order_types)
        and ((p.print_on = 'created'  and is_create)
          or (p.print_on = 'accepted' and is_accept))
      on conflict do nothing;
    end if;

    if is_cancel then
      update public.print_jobs set status = 'cancelled'
      where order_id = new.id and status = 'queued';
    end if;

    -- Un job 'cancelled' puede venir de 'queued' (arriba) o de 'sent' (cron, y
    -- ese sí pudo imprimirse). Solo vuelve a la cola el que nunca se mandó.
    if is_reopen then
      update public.print_jobs set status = 'queued', not_before = null
      where order_id = new.id and kind = 'order' and status = 'cancelled'
        and sent_at is null;
    end if;
  exception when others then
    -- Un ticket que no se encola nunca puede tumbar un pedido.
    raise warning 'enqueue_order_print failed for order %: % (%)', new.id, sqlerrm, sqlstate;
  end;

  return new;
end $$;

revoke all on function public.enqueue_order_print() from public, anon, authenticated;

create or replace function public.print_jobs_requeue()
returns integer
language sql
security definer
set search_path = ''
as $$
  with upd as (
    update public.print_jobs j
    set status = case
      when exists (select 1 from public.orders o
                   where o.id = j.order_id and o.status = 'cancelled') then 'cancelled'
      when j.attempts >= 3 then 'failed'
      else 'queued'
    end
    where j.status = 'sent'
      and j.sent_at < now() - interval '120 seconds'
    returning 1
  ),
  -- Regla 2: lo que lleva 2 h sin salir ya no se imprime.
  stale as (
    update public.print_jobs j
    set status = 'cancelled'
    where j.status = 'queued'
      and j.created_at < now() - interval '2 hours'
    returning 1
  )
  select ((select count(*) from upd) + (select count(*) from stale))::integer;
$$;

revoke all on function public.print_jobs_requeue() from public, anon, authenticated;
