import type { Metadata } from 'next';
import { MediaGallery } from '@/components/dashboard/MediaGallery';
import { getMetadataDashboardLocale } from '@/lib/dashboard-locale-server';
import { getDashboardTranslations } from '@/lib/dashboard-translations';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDashboardTranslations(await getMetadataDashboardLocale()).media_title };
}

export default function MediaPage() {
  return <MediaGallery />;
}
