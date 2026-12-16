import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { verifyAdmin } from '@/lib/auth/verify-admin';

// Auth-gated per request. Explicit, because the root layout no longer reads
// cookies (that made every route dynamic and broke the menu's ISR): without
// ADMIN_EMAIL at build time this layout redirects before touching cookies()
// and Next would freeze /admin as a static redirect to /login.
export const dynamic = 'force-dynamic';

export const metadata = {
  manifest: '/manifest-admin.json',
  // Sin traductor del navegador (tumba React al cambiar textos por debajo).
  other: { google: 'notranslate' },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail) {
    redirect('/login');
  }

  // Same check as every admin API: CSV of emails + confirmed email.
  if (!(await verifyAdmin())) {
    redirect('/login');
  }

  // Nonce de la CSP estricta del panel (src/proxy.ts → lib/csp/dashboard-csp.ts).
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <>
      {children}
      <script nonce={nonce} dangerouslySetInnerHTML={{
        __html: `
          if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('/sw-admin.js', { scope: '/admin' })
              .catch(() => {});
          }
        `,
      }} />
    </>
  );
}
