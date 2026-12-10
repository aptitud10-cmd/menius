'use client';

import { useEffect, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseBrowser, authRealtime } from '@/lib/supabase/browser';
import { uniqueTopic } from '@/lib/supabase/realtime-topic';
import type { ScreenThemeId } from '@/lib/counter-themes';
import { kitchenThemeId } from './model';

/**
 * Apariencia de la cocina = la del restaurante (la que se elige en el Counter, en
 * "Sonido y colores" → Pantalla; counter_settings.screen_theme). En vivo entre
 * tablets y releída al volver a primer plano, como el Counter. Sin fila (nunca se
 * guardaron los ajustes del Counter) → Oscuro. `live = false` (vista previa de desarrollo): fija.
 */
export function useKitchenTheme(restaurantId: string, initialSaved: string | null, live = true): ScreenThemeId {
  const [saved, setSaved] = useState<string | null>(initialSaved);

  useEffect(() => {
    if (!live) return;
    const supabase = getSupabaseBrowser();
    const refetch = () => {
      supabase.from('counter_settings').select('screen_theme').eq('restaurant_id', restaurantId).maybeSingle()
        .then(({ data, error }: { data: { screen_theme?: string | null } | null; error: unknown }) => {
          if (!error) setSaved(data?.screen_theme ?? null);
        });
    };
    let alive = true;
    let channel: RealtimeChannel | null = null;
    void authRealtime(supabase).then(() => {
      if (!alive) return;
      channel = supabase
        .channel(uniqueTopic(`kds-theme:${restaurantId}`))
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'counter_settings', filter: `restaurant_id=eq.${restaurantId}` },
          (payload: { new: unknown }) => {
            const row = payload.new as { restaurant_id?: string; screen_theme?: string | null } | null;
            if (row && row.restaurant_id) setSaved(row.screen_theme ?? null);
          },
        )
        .subscribe();
    });
    const onVisible = () => { if (document.visibilityState === 'visible') refetch(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [restaurantId, live]);

  return kitchenThemeId(saved);
}
