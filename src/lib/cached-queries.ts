import { unstable_cache } from "next/cache";
import {
  getCatalogProductBySlug,
  getCatalogProducts,
  getCategoryTree,
} from "@/lib/catalog";
import type { CatalogCategoryNode } from "@/lib/catalog";
import type { CatalogProductDetail, Product } from "@/lib/types";

/**
 * Consultas de storefront envueltas en `unstable_cache` con TAGS.
 *
 * Diferencia con la caché de lib (cache.ts):
 *  · unstable_cache vive en el Data Cache de Next.js — sirve el mismo
 *    resultado serializado entre despliegues/instancias y sobrevive
 *    reinicios del proceso.
 *  · Los tags (`fu-products`) permiten revalidar bajo demanda desde las
 *    mutaciones admin (invalidateCatalogCache → revalidateTag).
 *  · revalidate: 300 actúa como TTL de seguridad (5 min).
 *
 * NOTA (fix ISR roto 2025): las páginas que la consumen ya NO usan ISR de
 * página (`revalidate = 30` → `force-dynamic`) porque la revalidación SWR
 * del edge dejó de aterrizar en Vercel/Next 16.4 y las entradas quedaban
 * STALE-forever con el catálogo congelado del build. Estas funciones son
 * ahora LA capa de caché del storefront: cada render por petición pasa por
 * aquí (hit ~0 ms) y una mutación admin revalida por tag al instante.
 */

const PRODUCTS_REVALIDATE = 300; // 5 min — alineado con cache.ts

/* ---------------------------------------------------------------------
 * BLINDAJE DE BUILD — RESILIENCE A7+:
 * En `next build` las páginas ISR (/, /hombre, /mujer, /unisex, /kits,
 * /novedades…) se PRERENDERIZAN: si la DB no responde (TLS, credenciales,
 * red, tablas sin crear), el error subía por unstable_cache y MATABA el
 * despliegue entero (SELF_SIGNED_CERT_IN_CHAIN → exit 1 en Vercel).
 *
 * Durante la fase de build (NEXT_PHASE=phase-production-build) atrapamos
 * el error y prerenderizamos con datos de respaldo vacíos: el deploy
 * SIEMPRE sale. La ISR revalida al primer request (revalidate 30/300) y
 * el catálogo real aparece en ≤5 min sin tocar nada.
 *
 * En RUNTIME el comportamiento NO cambia: el error sube y la página
 * muestra su estado de error (A7); nunca se cachea un vacío que
 * envenenaría la caché 5 min.
 * ------------------------------------------------------------------- */
const IS_BUILD_PHASE =
  process.env.NEXT_PHASE === "phase-production-build";

/* Labels de consultas que fallaron durante el prerender — las páginas ISR
 * lo consultan (buildQueryFailed) para mostrar el aviso A7 en el HTML
 * prerenderizado en vez de un inicio vacío "silencioso". */
const BUILD_FAIL_LABELS = new Set<string>();

function buildSafe<T>(
  label: string,
  fallback: T,
  run: () => Promise<T>
): () => Promise<T> {
  return async () => {
    try {
      return await run();
    } catch (error) {
      if (!IS_BUILD_PHASE) throw error;
      BUILD_FAIL_LABELS.add(label);
      console.error(
        `[cached-queries] ${label} falló durante el build — prerender con respaldo vacío (la ISR revalida con datos reales al primer request):`,
        error instanceof Error ? error.message : error
      );
      return fallback;
    }
  };
}

/** ¿Falló esta consulta durante el prerender del build? Permite que la
 * página estática distinga "catálogo vacío" de "DB no disponible al
 * construir" y muestre el aviso de recuperación. En runtime el error sube
 * por la vía normal y este registro es irrelevante. */
export function buildQueryFailed(label: string): boolean {
  return BUILD_FAIL_LABELS.has(label);
}

/** Lista completa de productos activos (home + categorías).
 * En build, un fallo de DB prerenderiza la lista vacía en vez de romper
 * el deploy; en runtime los errores siguen subiendo sin cachearse. */
export const getProductsTagged = unstable_cache(
  buildSafe("getProducts", [] as Product[], getCatalogProducts),
  ["fu-products-all-v2"],
  { tags: ["fu-products"], revalidate: PRODUCTS_REVALIDATE }
);

/** Ficha completa de un producto por slug. */
export const getProductBySlugTagged = (slug: string) =>
  unstable_cache(
    buildSafe(
      `getProduct(${slug})`,
      null as CatalogProductDetail | null,
      () => getCatalogProductBySlug(slug)
    ),
    [`fu-product-${slug}-v2`],
    { tags: ["fu-products"], revalidate: PRODUCTS_REVALIDATE }
  )();

/** Árbol de categorías para la navegación. */
export const getCategoryTreeTagged = unstable_cache(
  buildSafe(
    "getCategoryTree",
    [] as CatalogCategoryNode[],
    getCategoryTree
  ),
  ["fu-categories-v2"],
  { tags: ["fu-products"], revalidate: PRODUCTS_REVALIDATE }
);
