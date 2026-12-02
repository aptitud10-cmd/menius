import type { Metadata } from 'next';
import { getLocalizedBlogPosts, getLocalizedCategories } from '@/lib/blog-data';
import { V2Page } from '@/components/landing-v2/V2Page';
import { V2BlogIndex } from '@/components/blog/V2BlogIndex';
import { blogIndexPath, type SiteLocale } from '@/lib/blog-slugs';
import { url } from '@/lib/site-url';

/** Índice del blog en un idioma fijo: /blog (inglés) y /es/blog (español). */

function getPageText(locale: SiteLocale) {
  if (locale === 'en') return {
    badge: 'Blog',
    title: 'Restaurant Resources',
    subtitle: 'Guides, strategies, and trends to digitize and grow your restaurant.',
    metaTitle: 'Blog — Resources for restaurants',
    metaDescription: 'Guides and articles on online ordering, QR menus, kitchen screens, delivery and marketing for independent restaurants.',
  };
  return {
    badge: 'Blog',
    title: 'Recursos para restaurantes',
    subtitle: 'Guías, estrategias y tendencias para digitalizar y hacer crecer tu restaurante.',
    metaTitle: 'Blog — Recursos para restaurantes',
    metaDescription: 'Guías y artículos sobre pedidos en línea, menús con QR, pantallas de cocina, delivery y marketing para restaurantes independientes.',
  };
}

export function blogIndexMetadata(locale: SiteLocale): Metadata {
  const pt = getPageText(locale);
  return {
    title: pt.metaTitle,
    description: pt.metaDescription,
    alternates: {
      canonical: url(blogIndexPath(locale)),
      languages: { en: url(blogIndexPath('en')), es: url(blogIndexPath('es')), 'x-default': url(blogIndexPath('en')) },
    },
    openGraph: {
      title: `${pt.metaTitle} | MENIUS`,
      description: pt.metaDescription,
      type: 'website',
      url: url(blogIndexPath(locale)),
      locale: locale === 'es' ? 'es_US' : 'en_US',
    },
  };
}

export function BlogIndexView({ locale }: { locale: SiteLocale }) {
  const pt = getPageText(locale);
  const posts = getLocalizedBlogPosts(locale);
  const categories = getLocalizedCategories(locale);

  return (
    <V2Page locale={locale} alt={blogIndexPath(locale === 'es' ? 'en' : 'es')}>
      <main id="main-content">
        <header className="ph ph-split">
          <div className="wrap">
            <div>
              <span className="stamp label">{pt.badge}</span>
              <h1>{pt.title}</h1>
            </div>
            <p className="lead">{pt.subtitle}</p>
          </div>
        </header>
        <V2BlogIndex posts={posts} categories={categories} locale={locale} />
      </main>
    </V2Page>
  );
}
