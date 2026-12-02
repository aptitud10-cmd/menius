import { createAdminClient } from "@/lib/supabase/admin";
import { getVisibleBlogPosts } from "@/lib/blog-data";
import { url } from "@/lib/site-url";
import { blogIndexPath, blogPostPath, COMPARE_SLUGS, comparePath, faqPath, pricingPath } from "@/lib/blog-slugs";
import { getStoreOverrides } from "@/lib/store-overrides";
import type { MetadataRoute } from "next";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticPages: MetadataRoute.Sitemap = [
    // Landing en inglés (/) y español (/es), enlazadas con hreflang.
    ...(["", "es"] as const).map((path) => ({
      url: url(path),
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: path ? 0.9 : 1,
      alternates: { languages: { en: url(), es: url("es"), "x-default": url() } },
    })),
    {
      url: url("signup"),
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    // Blog y preguntas frecuentes: una URL por idioma (lib/blog-slugs.ts).
    ...(["en", "es"] as const).flatMap((lc) => [
      {
        url: url(blogIndexPath(lc)),
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: 0.8,
        alternates: { languages: { en: url(blogIndexPath("en")), es: url(blogIndexPath("es")), "x-default": url(blogIndexPath("en")) } },
      },
      {
        url: url(faqPath(lc)),
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.7,
        alternates: { languages: { en: url(faqPath("en")), es: url(faqPath("es")), "x-default": url(faqPath("en")) } },
      },
    ]),
    // Precios y comparativas (2026-12-02): una URL por idioma.
    ...(["en", "es"] as const).flatMap((lc) => [
      {
        url: url(pricingPath(lc)),
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.8,
        alternates: { languages: { en: url(pricingPath("en")), es: url(pricingPath("es")), "x-default": url(pricingPath("en")) } },
      },
      ...COMPARE_SLUGS.map((slug) => ({
        url: url(comparePath(lc, slug)),
        lastModified: now,
        changeFrequency: "monthly" as const,
        priority: 0.7,
        alternates: { languages: { en: url(comparePath("en", slug)), es: url(comparePath("es", slug)), "x-default": url(comparePath("en", slug)) } },
      })),
    ]),
    {
      url: url("setup-profesional"),
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: url("privacy"),
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: url("terms"),
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: url("cookies"),
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: url("accessibility"),
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: url("demo"),
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    // Las tiendas demo (the-grill-house, la-casa-del-sabor) no van: son datos
    // de ejemplo y están en noindex. Se llega a ellas desde /demo.
    {
      url: url("start"),
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: url("changelog"),
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.5,
    },
    {
      url: url("status"),
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.3,
    },
  ];

  // Los posts ocultos (recorte EE.UU.) no van al sitemap: su URL da 404.
  const blogPages: MetadataRoute.Sitemap = getVisibleBlogPosts().flatMap((post) =>
    (["en", "es"] as const).map((lc) => ({
      url: url(blogPostPath(lc, post.slug)),
      lastModified: new Date(post.date),
      changeFrequency: "monthly" as const,
      priority: 0.7,
      alternates: {
        languages: {
          en: url(blogPostPath("en", post.slug)),
          es: url(blogPostPath("es", post.slug)),
          "x-default": url(blogPostPath("en", post.slug)),
        },
      },
    })),
  );

  try {
    const db = createAdminClient({ isr: true });
    const { data: restaurants } = await db
      .from("restaurants")
      .select("slug, created_at, address")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(5000);

    const restaurantPages: MetadataRoute.Sitemap = (restaurants ?? [])
      // Solo tiendas reales: sin dirección son cuentas de prueba o a medio
      // armar, y un restaurante sin dirección no le sirve a Google.
      .filter((r) => !getStoreOverrides(r.slug).noindex && !!r.address?.trim())
      .map((r) => ({
        url: url(r.slug),
        lastModified: new Date(r.created_at),
        changeFrequency: "daily" as const,
        priority: 0.9,
      }),
    );

    return [...staticPages, ...blogPages, ...restaurantPages];
  } catch {
    return [...staticPages, ...blogPages];
  }
}
