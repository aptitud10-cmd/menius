"use server";

import { createClient } from "@/lib/supabase/server";
import { getTenant } from "@/lib/auth/get-tenant";
import { createLogger } from "@/lib/logger";
import { revalidatePublicMenuForRestaurant } from "@/lib/revalidate-public-menu";

const logger = createLogger("actions:reservations");

/**
 * Refresca el menú público (ISR, revalidate=300) después de guardar los
 * ajustes de reservaciones desde el panel: el botón "Reservar" y su
 * configuración aparecen/desaparecen al instante, no hasta 5 min después.
 * El guardado lo hace ReservationsManager (cliente, RLS); esto solo invalida.
 * allowDevice: solo invalida cache de la tienda propia, no toca datos.
 */
export async function revalidateReservationSettings(): Promise<void> {
  try {
    const tenant = await getTenant({ allowDevice: true });
    if (!tenant) return;
    const supabase = await createClient();
    await revalidatePublicMenuForRestaurant(supabase, tenant.restaurantId);
  } catch (err: unknown) {
    logger.error("revalidate after reservation settings failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
