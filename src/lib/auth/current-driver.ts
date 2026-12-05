/**
 * El repartidor de la app nativa que hace el request (JWT Bearer).
 *
 * getDriverAuthUser valida el JWT; acá se busca la fila de drivers por
 * auth_user_id con el admin client (la identidad ya está verificada y solo se
 * lee SU fila). null = sin sesión, sin vincular o desactivado.
 */

import type { NextRequest } from 'next/server';
import { getDriverAuthUser } from '@/lib/auth/driver-auth';
import { createAdminClient } from '@/lib/supabase/admin';

export interface CurrentDriver {
  id: string;
  restaurantId: string;
  name: string;
}

export type CurrentDriverResult =
  | { ok: true; driver: CurrentDriver }
  | { ok: false; status: 401 | 403 | 404 | 500 };

export async function getCurrentDriver(req: NextRequest): Promise<CurrentDriverResult> {
  const user = await getDriverAuthUser(req);
  if (!user) return { ok: false, status: 401 };

  const { data, error } = await createAdminClient()
    .from('drivers')
    .select('id, restaurant_id, name, is_active')
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (error) return { ok: false, status: 500 };
  if (!data) return { ok: false, status: 404 };
  if (!data.is_active) return { ok: false, status: 403 };
  return { ok: true, driver: { id: data.id, restaurantId: data.restaurant_id, name: data.name } };
}
