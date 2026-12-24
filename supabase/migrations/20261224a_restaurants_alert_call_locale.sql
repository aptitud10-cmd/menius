-- Idioma de la llamada de aviso (2026-12-24).
-- Antes la llamada seguía el idioma del menú (restaurants.locale), pero es común
-- un menú en inglés con un dueño o personal que habla español. Ahora se elige al
-- lado del "Teléfono para alertas". null = sigue el idioma del menú (como antes).
alter table public.restaurants
  add column if not exists alert_call_locale text;

alter table public.restaurants
  drop constraint if exists restaurants_alert_call_locale_check;
alter table public.restaurants
  add constraint restaurants_alert_call_locale_check
  check (alert_call_locale is null or alert_call_locale in ('es', 'en'));

-- El dueño lo guarda desde el panel con su sesión (igual que 20261223a).
grant update (alert_call_locale) on public.restaurants to authenticated;
