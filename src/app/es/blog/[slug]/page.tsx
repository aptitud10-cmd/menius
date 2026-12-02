import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getVisibleBlogPosts } from "@/lib/blog-data";
import { BlogPostView, blogPostMetadata } from "@/components/blog/BlogPostView";
import { esSlugFromEn } from "@/lib/blog-slugs";

interface PageProps {
  params: Promise<{ slug: string }>;
}

// Artículos en español: /es/blog/<slug-es> (el slug original del artículo).
export function generateStaticParams() {
  return getVisibleBlogPosts().map((post) => ({ slug: post.slug }));
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { slug } = await props.params;
  return blogPostMetadata("es", slug);
}

export default async function BlogPostPageEs(props: PageProps) {
  const { slug } = await props.params;
  // Alguien cambió /blog por /es/blog con el slug en inglés: a su slug en español.
  const fromEn = esSlugFromEn(slug);
  if (fromEn) permanentRedirect(`/es/blog/${fromEn}`);
  if (!getVisibleBlogPosts().some((p) => p.slug === slug)) notFound();
  return <BlogPostView locale="es" esSlug={slug} />;
}
