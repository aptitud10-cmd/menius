import type { Metadata } from 'next';
import { getDashboardContext } from '@/lib/get-dashboard-context';
import { getMetadataDashboardLocale } from '@/lib/dashboard-locale-server';
import StripeGuideContent from './_content';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getMetadataDashboardLocale();
  return { title: locale === 'en' ? 'How to connect Stripe' : 'Cómo conectar Stripe' };
}

/** Guía del dueño para el alta en Stripe (direct charges). Idioma = el del panel (por defecto, el de la tienda). */
export default async function StripeGuidePage() {
  await getDashboardContext();
  return <StripeGuideContent />;
}
