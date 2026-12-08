'use client';

import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { getDashboardTranslations, type DashboardLocale, type DashboardTranslations } from '@/lib/dashboard-translations';
import { DASHBOARD_LOCALE_COOKIE } from '@/lib/dashboard-locale-cookie';

function writeLocaleCookie(locale: DashboardLocale) {
  document.cookie = `${DASHBOARD_LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

interface DashboardLocaleContextType {
  locale: DashboardLocale;
  setLocale: (locale: DashboardLocale) => void;
  t: DashboardTranslations;
}

const DashboardLocaleContext = createContext<DashboardLocaleContextType>({
  locale: 'es',
  setLocale: () => {},
  t: getDashboardTranslations('es'),
});

const STORAGE_KEY = 'menius-dashboard-locale';

export function DashboardLocaleProvider({
  children,
  defaultLocale = 'es',
}: {
  children: ReactNode;
  defaultLocale?: DashboardLocale;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<DashboardLocale>(() => {
    if (typeof window === 'undefined') return defaultLocale;
    const stored = localStorage.getItem(STORAGE_KEY) as DashboardLocale | null;
    return stored === 'en' || stored === 'es' ? stored : defaultLocale;
  });

  const setLocale = useCallback((newLocale: DashboardLocale) => {
    setLocaleState(newLocale);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, newLocale);
      writeLocaleCookie(newLocale);
      // Lo que arma el servidor (títulos, Inicio, Configuración) se vuelve a pedir
      // con el idioma nuevo.
      router.refresh();
    }
  }, [router]);

  // Quien eligió idioma antes de que existiera la cookie: copiarla una vez para
  // que el servidor también lo use.
  useEffect(() => {
    if (!document.cookie.split('; ').some((c) => c.startsWith(`${DASHBOARD_LOCALE_COOKIE}=`))) {
      writeLocaleCookie(locale);
      if (locale !== defaultLocale) router.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const t = getDashboardTranslations(locale);

  return (
    <DashboardLocaleContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </DashboardLocaleContext.Provider>
  );
}

export function useDashboardLocale() {
  return useContext(DashboardLocaleContext);
}
