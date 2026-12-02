import { describe, expect, it } from 'vitest';
import { getVisibleBlogPosts } from '@/lib/blog-data';
import { BLOG_EN_SLUGS, blogPostPath, enSlugOf, esSlugFromEn, spanishPathFor } from '@/lib/blog-slugs';

describe('blog — una URL por idioma', () => {
  const visible = getVisibleBlogPosts().map((p) => p.slug);

  it('todo artículo publicado tiene slug en inglés', () => {
    for (const es of visible) expect(BLOG_EN_SLUGS[es], es).toBeTruthy();
  });

  it('los slugs en inglés son únicos y no chocan con ningún slug en español', () => {
    const en = Object.values(BLOG_EN_SLUGS);
    expect(new Set(en).size).toBe(en.length);
    for (const s of en) expect(visible).not.toContain(s);
  });

  it('ida y vuelta entre idiomas', () => {
    for (const es of visible) {
      expect(esSlugFromEn(enSlugOf(es))).toBe(es);
      expect(blogPostPath('es', es)).toBe(`/es/blog/${es}`);
      expect(blogPostPath('en', es)).toBe(`/blog/${enSlugOf(es)}`);
    }
  });

  it('el proxy manda a la misma página en español', () => {
    expect(spanishPathFor('/faq')).toBe('/es/faq');
    expect(spanishPathFor('/blog')).toBe('/es/blog');
    expect(spanishPathFor('/blog/qr-codes-for-restaurants')).toBe('/es/blog/beneficios-codigos-qr-restaurantes');
    expect(spanishPathFor('/pricing')).toBe('/es/precios');
    expect(spanishPathFor('/compare/chownow')).toBe('/es/comparar/chownow');
    expect(spanishPathFor('/compare/owner-com')).toBe('/es/comparar/owner-com');
    expect(spanishPathFor('/compare/otra')).toBeNull();
    expect(spanishPathFor('/signup')).toBeNull();
    expect(spanishPathFor('/blog/a/b')).toBeNull();
  });
});
