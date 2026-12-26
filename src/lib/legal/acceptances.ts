import { createAdminClient } from '@/lib/supabase/admin';
import { captureError } from '@/lib/error-reporting';
import { LEGAL_VERSIONS, type LegalDocument, type LegalLocale } from './versions';

/**
 * Guarda qué aceptó el dueño, en qué versión y cuándo. Nunca lanza: perder la
 * constancia se avisa a Sentry, pero no frena un registro ni un guardado.
 */
export async function recordAcceptance(a: {
  documents: LegalDocument[];
  userId: string;
  restaurantId: string;
  locale: LegalLocale;
  ip: string | null;
  phone?: string | null;
}): Promise<boolean> {
  try {
    const { error } = await createAdminClient().from('legal_acceptances').insert(a.documents.map((document) => ({
      user_id: a.userId,
      restaurant_id: a.restaurantId,
      document,
      version: LEGAL_VERSIONS[document],
      locale: a.locale,
      phone: a.phone ?? null,
      ip: a.ip,
    })));
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    captureError(err, { route: 'recordAcceptance', restaurantId: a.restaurantId });
    return false;
  }
}

/**
 * ¿Este restaurante ya aceptó los Términos y la Privacidad vigentes? El panel lo pide
 * si no: restaurantes de antes de las constancias, sucursales y textos que cambiaron.
 * Si la consulta falla responde que sí: mejor no pedirlo que molestar por un error.
 */
export async function hasAcceptedTerms(restaurantId: string): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient()
      .from('legal_acceptances')
      .select('document, version')
      .eq('restaurant_id', restaurantId)
      .in('document', ['terms', 'privacy']);
    if (error) throw new Error(error.message);
    return (['terms', 'privacy'] as const).every((d) =>
      data.some((row) => row.document === d && row.version === LEGAL_VERSIONS[d]));
  } catch (err) {
    captureError(err, { route: 'hasAcceptedTerms', restaurantId });
    return true;
  }
}

type AlertCall = { alert_call_enabled?: boolean | null; alert_call_phone?: string | null } | null;

/** El permiso es por número: hace falta al prender la llamada y al cambiar el teléfono. */
export function needsAlertCallConsent(before: AlertCall, after: AlertCall): boolean {
  if (!after?.alert_call_enabled || !after.alert_call_phone) return false;
  return !before?.alert_call_enabled || before.alert_call_phone !== after.alert_call_phone;
}
