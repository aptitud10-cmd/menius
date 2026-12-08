import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Abre la sesión de un repartidor: crea su cuenta de Auth la primera vez y devuelve
 * un token de un solo uso que la app canjea con verifyOtp({ token_hash, type: 'magiclink' }).
 *
 * Cada repartidor tiene su propia cuenta con un email interno que no existe
 * (driver-<id>@drivers.menius.app): nunca recibe correo y no puede entrar al panel —
 * getTenant() no le encuentra tienda. generateLink NO envía email.
 *
 * Lo usan /api/driver/pair/poll (código aprobado en el panel) y
 * /api/driver/pair/review (acceso de los revisores de las tiendas).
 */
export async function issueDriverSession(
  db: SupabaseClient,
  driver: { id: string; name: string | null },
  restaurantId: string,
): Promise<{ tokenHash: string } | { step: string; error: unknown }> {
  const email = `driver-${driver.id}@drivers.menius.app`;

  // Primera vinculación: crear la cuenta. Si ya existe (se vinculó antes), seguir.
  const { error: createErr } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: String(driver.name ?? '') },
    app_metadata: { role: 'driver', driver_id: driver.id, restaurant_id: restaurantId },
  });
  if (createErr && createErr.code !== 'email_exists') return { step: 'createUser', error: createErr };

  const { data: link, error: linkErr } = await db.auth.admin.generateLink({ type: 'magiclink', email });
  const tokenHash = link?.properties?.hashed_token;
  const authUserId = link?.user?.id;
  if (linkErr || !tokenHash || !authUserId) return { step: 'generateLink', error: linkErr };

  const { error: updErr } = await db
    .from('drivers')
    .update({ auth_user_id: authUserId })
    .eq('id', driver.id)
    .eq('restaurant_id', restaurantId);
  if (updErr) return { step: 'link-driver', error: updErr };

  return { tokenHash };
}
