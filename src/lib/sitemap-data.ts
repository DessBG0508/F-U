import { LEGAL_DOCS } from "@/lib/legal-content";
import { getProductsTagged } from "@/lib/cached-queries";
import type { SitemapEntry } from "@/lib/seo";

/**
 * COLECTOR DE SITEMAP — datos reales de la DB para los XML.
 *
 *  · products.xml  → todos los productos ACTIVOS (17 hoy; crece solo)
 *  · categories.xml→ 5 rutas de categoría con página pública
 *  · legal.xml     → 9 documentos legales (excluye mapa-del-sitio:
 *                    página utilitaria interna, sin valor de indexación)
 *  · /sitemap.xml  → los tres juntos (validación Search Console 1-click)
 *
 * Fuentes cacheadas (unstable_cache, tags fu-products) — una mutación en
 * /admin invalida la entrada y el XML se regenera. Full Route Cache de
 * cada handler revalida a diario (update diario via cron = revalidate 24h).
 */

const PRODUCTS_BATCH = 5_000; // límite teórico del sitemap de productos

/** /mujer · /hombre · /unisex · /kits · /novedades (ofertas sin página). */
export const CATEGORY_ROUTES = [
  "/mujer",
  "/hombre",
  "/unisex",
  "/kits",
  "/novedades",
] as const;

export const LEGAL_IN_SITEMAP = LEGAL_DOCS.filter(
  (d) => d.slug !== "mapa-del-sitio"
);

export async function productSitemapEntries(): Promise<SitemapEntry[]> {
  try {
    const products = await getProductsTagged();
    return products
      .filter((p) => p.active)
      .slice(0, PRODUCTS_BATCH)
      .map((p) => ({
        loc: `/producto/${p.slug}`,
        changefreq: "weekly",
        priority: p.featured ? 0.9 : 0.8,
      }));
  } catch (error) {
    console.error("[sitemap] productos ilegibles:", error);
    return [];
  }
}

export function categorySitemapEntries(): SitemapEntry[] {
  return CATEGORY_ROUTES.map((loc) => ({
    loc,
    changefreq: "daily",
    priority: 0.7,
  }));
}

export function legalSitemapEntries(): SitemapEntry[] {
  return LEGAL_IN_SITEMAP.map((d) => ({
    loc: `/legal/${d.slug}`,
    changefreq: "yearly",
    priority: 0.3,
  }));
}

export function homeSitemapEntry(): SitemapEntry {
  return { loc: "/", changefreq: "daily", priority: 1.0 };
}

/** Sitemap completo: home + 17 productos + 5 categorías + 9 legales. */
export async function fullSitemapEntries(): Promise<SitemapEntry[]> {
  const [products] = await Promise.all([productSitemapEntries()]);
  return [
    homeSitemapEntry(),
    ...categorySitemapEntries(),
    ...products,
    ...legalSitemapEntries(),
  ];
}
