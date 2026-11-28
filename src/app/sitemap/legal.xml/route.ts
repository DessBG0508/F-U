import { legalSitemapEntries } from "@/lib/sitemap-data";
import { sitemapXml } from "@/lib/seo";

/** GET /sitemap/legal.xml — sub-sitemap de los 9 documentos legales. */
export const revalidate = 86400; /* literal — ver NOTA BUILD en products.xml */
export const dynamic = "force-static";

export async function GET(): Promise<Response> {
  return new Response(sitemapXml(legalSitemapEntries()), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
