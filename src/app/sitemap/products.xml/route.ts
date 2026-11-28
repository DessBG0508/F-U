import { productSitemapEntries } from "@/lib/sitemap-data";
import { sitemapXml } from "@/lib/seo";

/** GET /sitemap/products.xml — sub-sitemap de todos los productos activos. */
/* NOTA BUILD: el valor debe ser un LITERAL (86400), no una expresión
 * (60 * 60 * 24). El validador de segment configs de Turbopack (Next 16)
 * solo acepta literales — una BinaryExpression aborta el build de Vercel
 * con "Invalid segment configuration export detected". */
export const revalidate = 86400;
export const dynamic = "force-static";

export async function GET(): Promise<Response> {
  try {
    const entries = await productSitemapEntries();
    return new Response(sitemapXml(entries), {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error) {
    console.error("GET /sitemap/products.xml error:", error);
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" />',
      { status: 500, headers: { "Content-Type": "application/xml; charset=utf-8" } }
    );
  }
}
