import { JsonLd } from "@/components/fu/json-ld";
import { Storefront } from "@/components/fu/storefront";
import { buildQueryFailed, getProductsTagged } from "@/lib/cached-queries";
import { getSettings } from "@/lib/data";
import { DEFAULT_SETTINGS, type SiteSettings } from "@/lib/settings";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo";
import type { Product } from "@/lib/types";

/**
 * RENDER DINÁMICO con datos cacheados — fix producción 2025 (ISR roto).
 *
 * ANTES: home con ISR `revalidate = 30` + unstable_cache(tags: fu-products).
 * En el deploy real de Vercel (Next 16.4) la revalidación SWR de fondo dejó
 * de aterrizar: al editar el catálogo desde /admin, `revalidateTag` marcaba
 * las entradas como STALE y el edge servía el HTML congelado del build para
 * siempre (x-vercel-cache: STALE con age creciente, p. ej. 357→1123 s) —
 * el visitante veía productos viejos aunque la DB ya tuviera los cambios.
 *
 * AHORA: force-dynamic + datos por unstable_cache (TTL 5 min + invalidación
 * por tag en invalidateCatalogCache al mutar). Cada render lee la capa de
 * caché (memoria, ~0 ms caliente) y refleja las ediciones del panel al
 * instante; el peor caso (tag sin propagar) caduca en ≤5 min. Sin caché de
 * página en el edge: correctitud > caching para un catálogo administrable.
 */
export const dynamic = "force-dynamic";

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
