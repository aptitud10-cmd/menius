import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Metadata, Viewport } from 'next';
import { createClient } from '@/lib/supabase/server';
import { ConnectScreen } from '@/components/device/ConnectScreen';
import { isKitchenAppUserAgent } from '@/lib/safe-next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Connect tablet — MENIUS',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#050505',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

/**
 * The tablet apps' sign-in screen: shows a pairing code + QR that the owner
 * approves from their own phone (/app/link). Already signed in → straight to the
 * app's screen (Counter, or the kitchen for MENIUS Kitchen), so reopening the
 * app never lands here twice. ?app=kitchen shows the kitchen version in a browser.
 */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const app = isKitchenAppUserAgent((await headers()).get('user-agent')) || (await searchParams).app === 'kitchen'
    ? 'kitchen'
    : 'counter';
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect(app === 'kitchen' ? '/kds' : '/counter');

  const cookieStore = await cookies();
  const locale = cookieStore.get('menius_locale')?.value === 'en' ? 'en' : 'es';
  return <ConnectScreen locale={locale} app={app} />;
}
