import { BlogIndexView, blogIndexMetadata } from '@/components/blog/BlogIndexView';

// Español, estática (sin cookies). La versión en inglés vive en /blog.
export const metadata = blogIndexMetadata('es');

export default function BlogPageEs() {
  return <BlogIndexView locale="es" />;
}
