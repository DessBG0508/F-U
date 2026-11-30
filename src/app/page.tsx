import { JsonLd } from "@/components/fu/json-ld";
import { Storefront } from "@/components/fu/storefront";
import { buildQueryFailed, getProductsTagged } from "@/lib/cached-queries";
import { getSettings } from "@/lib/data";
import { DEFAULT_SETTINGS, type SiteSettings } from "@/lib/settings";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo";
import type { Product } from "@/lib/types";

/**
 * Home con ISR: revalidate 30 s + unstable_cache(tags: fu-products).
 * Los cambios del hero/settings se ven "en vivo" en ≤30 s (criterio de
 * aceptación) sin deploy; el catálogo además se revalida bajo demanda
 * al mutar desde /admin (revalidateTag en invalidateCatalogCache).
 */
export const revalidate = 30;

export default async function Home() {
  let products: Product[] = [];
  let catalogFailed = false; /* AUDITORÍA A7 — estado de error visible */
  try {
    products = await getProductsTagged();
  } catch (error) {
    catalogFailed = true;
    console.error("No se pudo cargar el catálogo:", error);
  }
  /* buildSafe protege el deploy prerenderizando vacío si la DB no responde
   * durante el build — pero eso no debe disfrazarse de "catálogo vacío":
   * mostramos el aviso A7 también en ese caso. */
  if (!catalogFailed && buildQueryFailed("getProducts")) {
    catalogFailed = true;
  }

  // JSON-LD de la home: Organization (logo, contacto, redes desde /admin)
  // y WebSite + SearchAction (sitelinks search box de Google).
  let settings: SiteSettings = DEFAULT_SETTINGS;
  try {
    settings = await getSettings();
  } catch {
    /* defaults */
  }

  return (
    <>
      <JsonLd data={organizationJsonLd(settings)} />
      <JsonLd data={websiteJsonLd(settings)} />
      <Storefront products={products} catalogFailed={catalogFailed} />
    </>
  );
}
