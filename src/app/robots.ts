import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

/**
 * GET /robots.txt — generado por convención de Next.js (app/robots.ts).
 *
 *  · Allow: / — todo el storefront es indexable.
 *  · Disallow: /admin, /api, /cuenta, /carrito — privado, sin SEO.
 *  · Sitemap → /sitemap.xml (sitemap completo con los 3 sub-sitemaps).
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api", "/cuenta", "/carrito", "/restablecer"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
