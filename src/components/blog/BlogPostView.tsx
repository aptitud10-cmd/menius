import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocalizedBlogPost, getLocalizedRelatedPosts } from "@/lib/blog-data";
import { V2BlogContent } from "@/components/blog/V2BlogContent";
import { V2Page } from "@/components/landing-v2/V2Page";
import { V3Closing } from "@/components/landing-v3/V3Sections";
import { url } from "@/lib/site-url";
import "@/components/landing-v3/landing-v3.css";
import { getLandingV3Copy } from "@/lib/landing-v3-copy";
import { blogIndexPath, blogPostPath, type SiteLocale } from "@/lib/blog-slugs";

/**
 * Un artículo del blog en un idioma fijo. Inglés en /blog/<slug-en>, español en
 * /es/blog/<slug-es> (ver lib/blog-slugs.ts). `esSlug` es el id del artículo.
 */

function otherLocale(locale: SiteLocale): SiteLocale {
  return locale === "es" ? "en" : "es";
}

export function blogPostMetadata(locale: SiteLocale, esSlug: string): Metadata {
  const post = getLocalizedBlogPost(esSlug, locale);
  if (!post) return { title: locale === "es" ? "Artículo no encontrado" : "Article not found" };

  const path = blogPostPath(locale, esSlug);
  const ogImage = url(`${path}/opengraph-image`);

  return {
    // El <title> usa la version corta cuando existe (Google corta cerca de los
    // 60 chars). openGraph/twitter siguen con el titular completo: al compartir
    // el enlace no hay ese limite y el titulo largo comunica mejor.
    title: post.seoTitle ?? post.title,
    description: post.description,
    authors: [{ name: post.author }],
    alternates: {
      canonical: url(path),
      languages: {
        en: url(blogPostPath("en", esSlug)),
        es: url(blogPostPath("es", esSlug)),
        "x-default": url(blogPostPath("en", esSlug)),
      },
    },
    openGraph: {
      title: post.title,
      description: post.description,
      type: "article",
      publishedTime: post.date,
      authors: [post.author],
      url: url(path),
      locale: locale === "es" ? "es_US" : "en_US",
      images: [{ url: ogImage, width: 1200, height: 630, alt: post.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: post.description,
      images: [ogImage],
    },
  };
}

function getUiText(locale: SiteLocale) {
  if (locale === "en")
    return {
      minRead: "min read",
      related: "Related articles",
    };
  return {
    minRead: "min de lectura",
    related: "Artículos relacionados",
  };
}

export function BlogPostView({ locale, esSlug }: { locale: SiteLocale; esSlug: string }) {
  const post = getLocalizedBlogPost(esSlug, locale);
  if (!post) notFound();

  const related = getLocalizedRelatedPosts(esSlug, locale, 3);
  const ui = getUiText(locale);
  const path = blogPostPath(locale, esSlug);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    inLanguage: locale,
    image: url(`${path}/opengraph-image`),
    datePublished: post.date,
    dateModified: post.date,
    author: { "@type": "Organization", name: post.author },
    publisher: {
      "@type": "Organization",
      name: "MENIUS",
      logo: { "@type": "ImageObject", url: url("/icons/icon-512.svg") },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url(path),
    },
  };

  return (
    <V2Page locale={locale} alt={blogPostPath(otherLocale(locale), esSlug)}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <main id="main-content">
        <article className="article">
          <div className="wrap">
            <header className="ph">
              <p className="crumb">
                <Link href={blogIndexPath(locale)}>← Blog</Link>
                <span aria-hidden="true">/</span>
                <span>{post.category}</span>
              </p>
              <h1 className="long">{post.title}</h1>
              <p className="ph-meta">
                <span>{formatDate(post.date, locale)}</span>
                <span>{post.readTime} {ui.minRead}</span>
                <span>{post.author}</span>
              </p>
            </header>
            <V2BlogContent content={post.content} />
          </div>
        </article>

        {related.length > 0 && (
          <section className="related" aria-labelledby="related-h">
            <div className="wrap">
              <h2 id="related-h">{ui.related}</h2>
              <ul className="posts">
                {related.map((r) => (
                  <li key={r.slug}>
                    <Link href={blogPostPath(locale, r.slug)}>
                      <p className="kicker"><b>{r.category}</b></p>
                      <h3>{r.title}</h3>
                      <span className="meta">{r.readTime} min · {formatDate(r.date, locale)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* El mismo cierre verde de la home nueva (v3). El de la v2 traía un aparato
            casi cuadrado que no se lee ni como tablet ni como celular. */}
        <div className="lv3">
          <V3Closing c={getLandingV3Copy(locale)} />
        </div>
      </main>
    </V2Page>
  );
}

function formatDate(dateStr: string, locale: string): string {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString(locale === "en" ? "en-US" : "es-MX", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
