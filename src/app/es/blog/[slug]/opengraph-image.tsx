import { getVisibleBlogPosts } from '@/lib/blog-data';
import { renderBlogOg } from '@/components/blog/blog-og';

export const runtime = 'edge';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function BlogOgImageEs({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return renderBlogOg(getVisibleBlogPosts().find((p) => p.slug === slug));
}
