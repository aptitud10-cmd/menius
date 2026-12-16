import '@/app/globals.css';
import { DashboardLocaleProvider } from '@/hooks/use-dashboard-locale';

// Sin traductor del navegador: KDS y Counter tienen su propio idioma, y el
// traductor cambia textos por debajo de React y tumba la pantalla en pleno servicio.
export const metadata = {
  title: 'KDS — MENIUS',
  other: { google: 'notranslate' },
};

export default function KDSRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardLocaleProvider>
      <div translate="no" className="h-dvh w-screen overflow-hidden bg-gray-950 text-white flex flex-col">
        {children}
      </div>
    </DashboardLocaleProvider>
  );
}
