import { getLocalizedPost, getVisibleBlogPosts } from '@/lib/blog-data';
import { esSlugFromEn } from '@/lib/blog-slugs';
import { renderBlogOg } from '@/components/blog/blog-og';

export const runtime = 'edge';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function BlogOgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const esSlug = esSlugFromEn(slug) ?? slug;
  const post = getVisibleBlogPosts().find((p) => p.slug === esSlug);
  return renderBlogOg(post && getLocalizedPost(post, 'en'));
}
