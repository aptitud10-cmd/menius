-- Plan Comisión 4% eliminado (direct charges, 2026-12-10): MENIUS ya no cobra
-- comisión por orden. Ningún código lee restaurants.commission_plan.
--
-- guard_tablet_restaurant_payments() la compara en cada UPDATE de restaurants:
-- se redefine SIN esa columna ANTES del drop (con la columna borrada, la
-- función fallaría en cada edición de un restaurante).

CREATE OR REPLACE FUNCTION public.guard_tablet_restaurant_payments()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'DELETE' then
    if public.current_session_is_device() then
      raise exception 'TABLET_MONEY_LOCKED: una tablet no borra la tienda' using errcode = '42501';
    end if;
    return old;
  end if;
  if (new.payment_methods_enabled, new.tax_rate, new.tax_included, new.tax_label, new.currency,
      new.country_code, new.stripe_account_id, new.stripe_onboarding_complete, new.mp_access_token,
      new.mp_enabled, new.wompi_public_key, new.wompi_integrity_secret_enc, new.wompi_events_secret_enc,
      new.wompi_connected, new.custom_domain)
     is distinct from
     (old.payment_methods_enabled, old.tax_rate, old.tax_included, old.tax_label, old.currency,
      old.country_code, old.stripe_account_id, old.stripe_onboarding_complete, old.mp_access_token,
      old.mp_enabled, old.wompi_public_key, old.wompi_integrity_secret_enc, old.wompi_events_secret_enc,
      old.wompi_connected, old.custom_domain)
     and public.current_session_is_device() then
    raise exception 'TABLET_MONEY_LOCKED: una tablet no cambia cobros ni impuesto' using errcode = '42501';
  end if;
  return new;
end;
$function$;

ALTER TABLE public.restaurants DROP COLUMN IF EXISTS commission_plan;
