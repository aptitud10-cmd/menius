import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { deviceHomePath } from '@/lib/safe-next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getDeviceSession } from '@/lib/auth/device-session';

export interface DashboardContext {
  supabase: SupabaseClient;
  userId: string;
  userEmail: string | null;
  restaurantId: string;
  /** Tablet con el panel del dueño abierto por PIN: el layout muestra la franja para volver. */
  panelTablet: boolean;
}

/**
 * allowDevice: solo las pantallas de pedidos (Counter y cocina /kds) lo pasan en
 * true. Una tablet vinculada con código que llega a cualquier otra cosa vuelve a
 * su pantalla: /kds en la app MENIUS Kitchen, /counter en las demás.
 * ownerOnly: páginas delicadas (llaves de API…). Una tablet, aunque tenga el
 * panel abierto con PIN, vuelve al inicio del panel.
 */
export const getDashboardContext = cache(async (allowDevice: boolean = false, ownerOnly: boolean = false): Promise<DashboardContext> => {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const [{ data: profile }, device] = await Promise.all([
    supabase
      .from('profiles')
      .select('default_restaurant_id')
      .eq('user_id', user.id)
      .maybeSingle(),
    getDeviceSession(supabase),
  ]);

  if (device.isDevice && !allowDevice) redirect(deviceHomePath((await headers()).get('user-agent')));
  if (ownerOnly && device.isTablet) redirect('/app');

  // La tablet sigue a la tienda a la que se vinculó, no a la elegida en el panel.
  const restaurantId = device.restaurantId ?? profile?.default_restaurant_id;
  if (!restaurantId) redirect('/onboarding/create-restaurant');

  // Segunda capa (igual que getTenant): default_restaurant_id solo no prueba que
  // la tienda sea suya. Las tablets son sesiones del dueño, así que también pasan.
  const { data: owned } = await supabase
    .from('restaurants')
    .select('id')
    .eq('id', restaurantId)
    .eq('owner_user_id', user.id)
    .maybeSingle();
  if (!owned) redirect('/onboarding/create-restaurant');

  return {
    supabase,
    userId: user.id,
    userEmail: user.email ?? null,
    restaurantId,
    panelTablet: device.panelUnlocked,
  };
});
