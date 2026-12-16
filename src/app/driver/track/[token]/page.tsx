/**
 * Driver tracking page — server component wrapper.
 * Reads `?lang` from searchParams (server-side, always reliable) and
 * passes it to the client component that handles all interactivity.
 */
import type { Metadata } from 'next';
import { DriverRouteClient } from './DriverRouteClient';

export const dynamic = 'force-dynamic';

// Sin traductor del navegador: la página ya sale en ES/EN (?lang) y el traductor
// cambia textos por debajo de React y la tumba mientras el repartidor va en camino.
export const metadata: Metadata = { other: { google: 'notranslate' } };

interface PageProps {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ lang?: string }>;
}

export default async function DriverTrackPage(props: PageProps) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const lang = searchParams?.lang === 'en' ? 'en' : 'es';
  // key: al escanear el próximo ticket la URL cambia y el viaje arranca de cero.
  return <DriverRouteClient key={params.token} token={params.token} lang={lang} />;
}
