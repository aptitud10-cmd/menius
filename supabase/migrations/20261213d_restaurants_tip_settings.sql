-- Propinas configurables por el dueño (tanda 2, 2026-12-13).
-- null = lo de fábrica (lib/tip-settings.ts): propina prendida en delivery,
-- pickup y mesa; delivery 15/18/20 %, pickup y mesa 10/15/20 %; aviso sin "100 %".
-- Forma: { delivery: {enabled, percents[3]}, pickup: {...}, dine_in: {...}, full_to_staff }
-- Se escribe solo desde el servidor (service role) tras validar en
-- /api/tenant/restaurant: no se da grant de UPDATE a authenticated, así una
-- tablet abierta por PIN no la cambia por PostgREST directo.
alter table public.restaurants add column if not exists tip_settings jsonb;

comment on column public.restaurants.tip_settings is
  'Propinas del dueño: {delivery|pickup|dine_in: {enabled, percents[3]}, full_to_staff}. null = de fábrica (lib/tip-settings.ts).';
