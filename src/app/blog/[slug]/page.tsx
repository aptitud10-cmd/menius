import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getVisibleBlogPosts } from "@/lib/blog-data";
import { BlogPostView, blogPostMetadata } from "@/components/blog/BlogPostView";
import { enSlugOf, esSlugFromEn, hasEnSlug } from "@/lib/blog-slugs";

interface PageProps {
  params: Promise<{ slug: string }>;
}

// Artículos en inglés: /blog/<slug-en>. Los ocultos (recorte EE.UU.) no se
// generan y su URL da 404.
export function generateStaticParams() {
  return getVisibleBlogPosts().map((post) => ({ slug: enSlugOf(post.slug) }));
}

/**
 * Resuelve el id del artículo. Las URLs viejas /blog/<slug-es> (indexadas en
 * inglés hasta 2026-12-02) redirigen 308 a su slug en inglés.
 */
function resolve(slug: string): string {
  const fromEn = esSlugFromEn(slug);
  if (fromEn) return fromEn;
  if (hasEnSlug(slug)) permanentRedirect(`/blog/${enSlugOf(slug)}`);
  // Sin versión en inglés con slug propio: el slug es el mismo en los dos idiomas.
  if (getVisibleBlogPosts().some((p) => p.slug === slug)) return slug;
  notFound();
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { slug } = await props.params;
  const esSlug = esSlugFromEn(slug) ?? slug;
  return blogPostMetadata("en", esSlug);
}

export default async function BlogPostPage(props: PageProps) {
  const { slug } = await props.params;
  return <BlogPostView locale="en" esSlug={resolve(slug)} />;
}
