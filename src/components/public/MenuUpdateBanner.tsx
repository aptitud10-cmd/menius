'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { loadSupabaseBrowser } from '@/lib/supabase/browser-lazy';
import { afterPageLoad } from '@/lib/after-page-load';
import { getTranslations } from '@/lib/translations';
import { uniqueTopic } from '@/lib/supabase/realtime-topic';

interface MenuUpdateBannerProps {
  restaurantId: string;
  locale?: string;
  /** Pausing orders writes to restaurants too: that change is shown by the
   *  menu's store strip, not as "Menu updated · Reload" stacked on top. */
  initialPausedUntil?: string | null;
}

export function MenuUpdateBanner({ restaurantId, locale, initialPausedUntil = null }: MenuUpdateBannerProps) {
  const pausedRef = useRef<string | null>(initialPausedUntil);
  const t = getTranslations(locale ?? 'es');
  const router = useRouter();
  const [hasUpdate, setHasUpdate] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!restaurantId) return;

    let cancelled = false;
    let off: (() => void) | null = null;
    // Después de la carga: no compite con la foto de portada.
    const cancelOpen = afterPageLoad(() => {
    void loadSupabaseBrowser().then((supabase) => {
    if (cancelled) return;
    const channel = supabase
      .channel(uniqueTopic(`menu-updates:${restaurantId}`))
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'restaurants', filter: `id=eq.${restaurantId}` },
        (payload: { new: unknown }) => {
          const next = (payload.new as { orders_paused_until?: string | null }).orders_paused_until ?? null;
          if (next !== pausedRef.current) {
            pausedRef.current = next;
            return;
          }
          setHasUpdate(true);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products', filter: `restaurant_id=eq.${restaurantId}` },
        () => setHasUpdate(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'categories', filter: `restaurant_id=eq.${restaurantId}` },
        () => setHasUpdate(true)
      )
      .subscribe();
    off = () => { void supabase.removeChannel(channel); };
    }).catch(() => { /* sin red */ });
    });

    return () => { cancelled = true; cancelOpen(); off?.(); };
  }, [restaurantId]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => {
      setHasUpdate(false);
      setRefreshing(false);
    }, 1000);
  }, [router]);

  if (!hasUpdate) return null;

  return (
    <div className="fixed top-0 left-0 right-0 z-90 flex justify-center px-4 pt-2 pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-gray-900 text-white shadow-xl shadow-black/20 border border-white/10 text-sm font-medium animate-in slide-in-from-top-2 duration-300">
        <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse shrink-0" />
        <span>{t.menuUpdated}</span>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-xs font-semibold disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
          {t.menuReload}
        </button>
      </div>
    </div>
  );
}
