import { BlogIndexView, blogIndexMetadata } from '@/components/blog/BlogIndexView';

// Inglés, estática (sin cookies). La versión en español vive en /es/blog.
export const metadata = blogIndexMetadata('en');

export default function BlogPage() {
  return <BlogIndexView locale="en" />;
}
