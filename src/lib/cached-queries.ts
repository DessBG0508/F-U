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
 * Solo para SERVER COMPONENTS (home, categorías, ficha de producto).
 * Las rutas API siguen usando cache.ts directamente.
 */

const PRODUCTS_REVALIDATE = 300; // 5 min — alineado con cache.ts

/** Lista completa de productos activos (home + categorías).
 * IMPORTANTE: los errores NO se cachean — si la query falla, el error
 * sube y la página muestra su estado de error (A7); nunca se persiste
 * un array vacío que envenenaría la caché 5 min. */
export const getProductsTagged = unstable_cache(
  async (): Promise<Product[]> => getCatalogProducts(),
  ["fu-products-all-v2"],
  { tags: ["fu-products"], revalidate: PRODUCTS_REVALIDATE }
);

/** Ficha completa de un producto por slug (los errores no se cachean). */
export const getProductBySlugTagged = (slug: string) =>
  unstable_cache(
    async (): Promise<CatalogProductDetail | null> => getCatalogProductBySlug(slug),
    [`fu-product-${slug}-v2`],
    { tags: ["fu-products"], revalidate: PRODUCTS_REVALIDATE }
  )();

/** Árbol de categorías para la navegación (los errores no se cachean). */
export const getCategoryTreeTagged = unstable_cache(
  async (): Promise<CatalogCategoryNode[]> => getCategoryTree(),
  ["fu-categories-v2"],
  { tags: ["fu-products"], revalidate: PRODUCTS_REVALIDATE }
);
