import { url } from "@/lib/site-url";
import type { MetadataRoute } from "next";

/** Con "$" y "/" para no tapar una tienda cuyo slug empiece igual (p. ej. /kdsburger). */
const WORK_SCREENS = ["/counter", "/kds", "/driver", "/preview-counter", "/preview-kds"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // /counter, /kds y /driver son pantallas de trabajo del restaurante, no
        // páginas para buscar. (Antes vivían en public/robots.txt, que Next
        // ignoraba porque manda este archivo.)
        disallow: ["/app/", "/api/", "/onboarding/", "/auth/", "/admin/", ...WORK_SCREENS.flatMap((p) => [`${p}$`, `${p}/`])],
      },
    ],
    sitemap: url("sitemap.xml"),
  };
}
