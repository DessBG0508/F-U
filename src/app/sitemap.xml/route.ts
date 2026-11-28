import { fullSitemapEntries } from "@/lib/sitemap-data";
import { sitemapXml } from "@/lib/seo";

/**
 * GET /sitemap.xml — sitemap COMPLETO generado desde la DB:
 * 1 home + 5 categorías + 17 productos (activos) + 9 legales.
 *
 * Sub-sitemaps equivalentes (para Search Console / catálogo grande):
 *   /sitemap/products.xml · /sitemap/categories.xml · /sitemap/legal.xml
 *
 * Update diario: Full Route Cache revalida cada 24 h y cualquier mutación
 * del catálogo desde /admin invalida el tag fu-products al instante.
 */
export const revalidate = 86400; // 24 h — literal (no 60*60*24): el validador de segment configs de Turbopack no evalúa BinaryExpression
export const dynamic = "force-static";

export async function GET(): Promise<Response> {
  try {
    const entries = await fullSitemapEntries();
    return new Response(sitemapXml(entries), {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control":
          "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error) {
    console.error("GET /sitemap.xml error:", error);
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" />',
      { status: 500, headers: { "Content-Type": "application/xml; charset=utf-8" } }
    );
  }
}
