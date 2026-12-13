-- Las tablas _bk_* (respaldos manuales de ediciones del menú, nov-dic 2026)
-- salen de public: 49 tablas, ~1.9 MB, sin FKs, sin vistas, sin uso en el código.
-- Se MUEVEN (no se borran) a un schema que PostgREST no expone y al que
-- anon/authenticated no tienen acceso. Para recuperar una:
--   alter table archive._bk_x set schema public;
-- Respaldos nuevos de este tipo: crearlos directo en archive.
create schema if not exists archive;
revoke all on schema archive from public, anon, authenticated;

do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname like '\_bk\_%'
  loop
    execute format('alter table public.%I set schema archive', t.relname);
  end loop;
end $$;
