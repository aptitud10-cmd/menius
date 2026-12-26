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

type AlertCall = { alert_call_enabled?: boolean | null; alert_call_phone?: string | null } | null;

/** El permiso es por número: hace falta al prender la llamada y al cambiar el teléfono. */
export function needsAlertCallConsent(before: AlertCall, after: AlertCall): boolean {
  if (!after?.alert_call_enabled || !after.alert_call_phone) return false;
  return !before?.alert_call_enabled || before.alert_call_phone !== after.alert_call_phone;
}
