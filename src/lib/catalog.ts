import { db } from "@/lib/db";
import { CACHE_TTL, getOrSet } from "@/lib/cache";
import { invalidateCatalogCache, LIST_ROW_CAP } from "@/lib/data";
import { isPostgresEnabled } from "@/lib/pg";
import { SEARCH_ENGINE } from "@/lib/search-index";
import * as catalogPg from "@/lib/catalog-pg";
import type {
  CatalogImage,
  CatalogNotes,
  CatalogProductDetail,
  CatalogReview,
  CatalogSearchHit,
  CatalogVariant,
  Product,
  SizeOption,
} from "@/lib/types";
import { normalizeText } from "@/lib/types";

/**
 * Capa de datos del CATÁLOGO NORMALIZADO — F&U Perfumes.
 *
 * Fuente de verdad: categories · catalog_products · product_variants ·
 * product_images · product_notes · product_reviews · collections.
 * (La tabla legacy `Product` queda como respaldo histórico.)
 *
 * ROUTING DE BACKEND: cuando SUPABASE_DB_URL está definido (.env), TODAS
 * las funciones de esta capa delegan en src/lib/catalog-pg.ts (postgres
 * vía pg pool). Sin esa variable, se usa la implementación Prisma/SQLite
 * de abajo (fallback "local"). Las firmas y formas de retorno son idénticas.
 *
 * La interfaz `SearchBackend` deja preparado el swap a Meilisearch /
 * Typesense / Algolia: basta con implementar el método search() y
 * exportarlo como SEARCH_BACKEND (p.ej. mini-servicio Fastify).
 */

/* ---------- Tipos internos ---------- */

export type CatalogCategory = {
  id: string;
  slug: string;
  name: string;
  themeColor: string;
  parentId: string | null;
  sortOrder: number;
  isVirtual: boolean;
};

export type CatalogCategoryNode = CatalogCategory & {
  children: CatalogCategory[];
  productCount: number;
};

export type AdminCatalogProduct = Product & {
  sku: string;
  brand: string;
  categoryId: string;
  categorySlug: string;
  categoryPath: { id: string; slug: string; name: string }[];
  minStock: number;
  totalStock: number;
  lowStock: boolean;
  imagesCount: number;
  notesCount: number;
  collections: { id: string; name: string }[];
  createdAt: string;
};

/* ---------- SKU ---------- */

const slugToken = (s: string) =>
  normalizeText(s).replace(/[^a-z0-9]+/g, "").toUpperCase().slice(0, 8);

export function buildSku(slug: string, sizeMl: number): string {
  return `FU-${slugToken(slug)}-${String(sizeMl).padStart(3, "0")}`;
}

/* ---------- Categorías ---------- */

export async function ensureCategories(): Promise<void> {
  if (isPostgresEnabled()) return catalogPg.ensureCategoriesPg();
  const tops: [string, string, string, number][] = [
    ["mujer", "Mujer", "#b89968", 1],
    ["hombre", "Hombre", "#8b8b8b", 2],
    ["unisex", "Unisex", "#2563eb", 3],
    ["kits", "Kits", "#e8c5c0", 4],
    ["novedades", "Novedades", "#d4af37", 5],
    ["ofertas", "Ofertas", "#8b6f47", 6],
  ];
  for (const [slug, name, color, order] of tops) {
    await db.category.upsert({
      where: { slug },
      update: { name, themeColor: color, sortOrder: order },
      create: {
        slug,
        name,
        themeColor: color,
        sortOrder: order,
        isVirtual: slug === "novedades" || slug === "ofertas",
      },
    });
  }
}

export async function getCategoryTree(): Promise<CatalogCategoryNode[]> {
  if (isPostgresEnabled()) return catalogPg.getCategoryTreePg();
  const all = await db.category.findMany({
    orderBy: { sortOrder: "asc" },
    include: { products: { select: { id: true } } },
  });
  const tops = all.filter((c) => !c.parentId);
  return tops.map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    themeColor: t.themeColor,
    parentId: null,
    sortOrder: t.sortOrder,
    isVirtual: t.isVirtual,
    productCount: t.products.length,
    children: all
      .filter((c) => c.parentId === t.id)
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        themeColor: c.themeColor,
        parentId: c.parentId,
        sortOrder: c.sortOrder,
        isVirtual: c.isVirtual,
        productCount: c.products.length,
        children: [],
      })),
  }));
}

/** Crea (si falta) la subcategoría `${genero}-${familia}` y devuelve su id. */
export async function ensureFamilyCategory(
  topSlug: string,
  familySlug: string,
  familyName: string
): Promise<string> {
  if (isPostgresEnabled())
    return catalogPg.ensureFamilyCategoryPg(topSlug, familySlug, familyName);
  const top = await db.category.findUnique({ where: { slug: topSlug } });
  if (!top) throw new Error(`Categoría ${topSlug} no existe`);
  const leafSlug = `${topSlug}-${familySlug}`;
  const existing = await db.category.findUnique({ where: { slug: leafSlug } });
  if (existing) return existing.id;
  const leaf = await db.category.create({
    data: {
      slug: leafSlug,
      name: familyName,
      themeColor: top.themeColor,
      parentId: top.id,
      sortOrder: 10,
    },
  });
  return leaf.id;
}

/* ---------- Mapeo a la ficha UI (Product) ---------- */

function toUiProduct(
  p: {
    id: string;
    slug: string;
    name: string;
    subtitle: string;
    family: string;
    format: string;
    description: string;
    duration: string;
    projection: string;
    isActive: boolean;
    isFeatured: boolean;
    isNew: boolean;
    variants: { id: string; sizeMl: number; price: number; oldPrice: number | null; stock: number }[];
    images: { url: string; isPrimary: boolean; sortOrder: number }[];
    reviews: { rating: number }[];
  },
  legacyFallback?: { rating?: number; reviews?: number }
): Product {
  const variants = [...p.variants].sort((a, b) => a.sizeMl - b.sizeMl);
  const def =
    variants.find((v) => v.sizeMl === Math.max(...variants.map((x) => x.sizeMl))) ??
    variants[0];
  const sizes: SizeOption[] = variants.map((v) => ({
    ml: v.sizeMl,
    label: `${v.sizeMl} ml`,
    price: v.price,
    stock: v.stock,
    variantId: v.id,
  }));
  const primary =
    p.images.find((i) => i.isPrimary) ??
    [...p.images].sort((a, b) => a.sortOrder - b.sortOrder)[0];
  const ratings = p.reviews.map((r) => r.rating);
  const avg =
    ratings.length > 0
      ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
      : (legacyFallback?.rating ?? 4.5);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    subtitle: p.subtitle,
    category: "MUJER", // se sobreescribe por el llamador si necesita
    family: p.family,
    type: p.format,
    description: p.description,
    notesTop: "",
    notesHeart: "",
    notesBase: "",
    duration: p.duration,
    projection: p.projection,
    sizes,
    price: def?.price ?? 0,
    comparePrice: def?.oldPrice ?? null,
    isNew: p.isNew,
    featured: p.isFeatured,
    active: p.isActive,
    rating: avg,
    reviews: Math.max(ratings.length, legacyFallback?.reviews ?? 0),
    image: primary?.url ?? "/products/hero-aureum.jpg",
  };
}

/* =====================================================================
 * CACHÉ DE CATÁLOGO (escalabilidad)
 *  · Lecturas de storefront: TTL 5 min (namespace "products")
 *  · Toda mutación llama a invalidateCatalogCache() → catálogo + índice
 *    de búsqueda se reconstruyen en la siguiente petición (sin deploy).
 *  · El hit ratio se expone en /api/health (criterio > 80%).
 * ===================================================================== */

async function withCatalogInvalidation<T>(fn: () => Promise<T>): Promise<T> {
  const result = await fn();
  await invalidateCatalogCache();
  return result;
}

/** Productos visibles en la tienda (solo activos) con variantes y stock. */
export async function getCatalogProducts(): Promise<Product[]> {
  return getOrSet<Product[]>("products", "all-active", CACHE_TTL.products, async () => {
  if (isPostgresEnabled()) return catalogPg.getCatalogProductsPg();
  const rows = await db.catalogProduct.findMany({
    where: { isActive: true },
    include: {
      variants: true,
      images: true,
      reviews: { select: { rating: true } },
      category: { include: { parent: true } },
    },
    orderBy: { createdAt: "asc" },
    take: LIST_ROW_CAP, /* AUDITORÍA B16 */
  });
  return rows.map((p) => {
    const ui = toUiProduct(p);
    const topSlug = p.category.parent?.slug ?? p.category.slug;
    ui.category =
      topSlug === "mujer"
        ? "MUJER"
        : topSlug === "hombre"
          ? "HOMBRE"
          : topSlug === "unisex"
            ? "UNISEX"
            : "KIT";
    return ui;
  });
  });
}

/** Alias UI legacy usado por las páginas de categoría y el inicio. */
export const getProducts = getCatalogProducts;

/** Solo los desactivados (compatibilidad con vistas antiguas). */
export async function getInactiveProducts(): Promise<Product[]> {
  if (isPostgresEnabled()) return catalogPg.getInactiveProductsPg();
  const rows = await db.catalogProduct.findMany({
    where: { isActive: false },
    include: {
      variants: true,
      images: true,
      reviews: { select: { rating: true } },
      category: { include: { parent: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((p) => {
    const ui = toUiProduct(p);
    const topSlug = p.category.parent?.slug ?? p.category.slug;
    ui.category =
      topSlug === "mujer" ? "MUJER" : topSlug === "hombre" ? "HOMBRE" : topSlug === "unisex" ? "UNISEX" : "KIT";
    return ui;
  });
}

/* ---------- Detalle /producto/[slug] ---------- */

export async function getCatalogProductBySlug(
  slug: string,
  includeInactive = false
): Promise<CatalogProductDetail | null> {
  return getOrSet<CatalogProductDetail | null>(
    "products",
    `detail:${slug}:${includeInactive ? "all" : "active"}`,
    CACHE_TTL.products,
    async () => {
  if (isPostgresEnabled())
    return catalogPg.getCatalogProductBySlugPg(slug, includeInactive);
  const p = await db.catalogProduct.findUnique({
    where: { slug },
    include: {
      category: { include: { parent: true } },
      variants: true,
      images: true,
      notes: true,
      reviews: { orderBy: { createdAt: "desc" } },
      collections: { include: { collection: true } },
    },
  });
  if (!p) return null;
  if (!p.isActive && !includeInactive) return null;

  const variants: CatalogVariant[] = [...p.variants]
    .sort((a, b) => a.sizeMl - b.sizeMl)
    .map((v) => ({
      id: v.id,
      sizeMl: v.sizeMl,
      price: v.price,
      oldPrice: v.oldPrice,
      stock: v.stock,
      sku: v.sku,
      barcode: v.barcode,
      isDefault: v.isDefault,
    }));

  const images: CatalogImage[] = [...p.images]
    .sort((a, b) => a.sortOrder - b.sortOrder || Number(b.isPrimary) - Number(a.isPrimary))
    .map((i) => ({
      id: i.id,
      url: i.url,
      alt: i.alt,
      sortOrder: i.sortOrder,
      isPrimary: i.isPrimary,
    }));

  const notes: CatalogNotes = { salida: [], corazon: [], fondo: [] };
  for (const n of [...p.notes].sort((a, b) => a.sortOrder - b.sortOrder)) {
    if (n.noteType === "salida") notes.salida.push(n.ingredient);
    else if (n.noteType === "corazon") notes.corazon.push(n.ingredient);
    else if (n.noteType === "fondo") notes.fondo.push(n.ingredient);
  }

  const reviews: CatalogReview[] = p.reviews.map((r) => ({
    id: r.id,
    authorName: r.authorName,
    rating: r.rating,
    title: r.title,
    body: r.body,
    isVerified: r.isVerified,
    helpfulCount: r.helpfulCount,
    createdAt: r.createdAt.toISOString(),
  }));

  const topSlug = p.category.parent?.slug ?? p.category.slug;
  const topName = p.category.parent?.name ?? p.category.name;
  const topHref =
    topSlug === "mujer"
      ? "/mujer"
      : topSlug === "hombre"
        ? "/hombre"
        : topSlug === "unisex"
          ? "/unisex"
          : "/kits";

  const breadcrumbs = [
    { name: "Inicio", href: "/" },
    { name: topName, href: topHref },
    ...(p.category.parent
      ? [{ name: p.category.name, href: `${topHref}?familia=${p.family.toLowerCase()}` }]
      : []),
    { name: p.name, href: null },
  ];

  const related = await getRelatedProducts(p.family, p.id, 4);

  return {
    id: p.id,
    sku: p.sku,
    slug: p.slug,
    name: p.name,
    subtitle: p.subtitle,
    brand: p.brand,
    description: p.description,
    family: p.family,
    format: p.format,
    duration: p.duration,
    projection: p.projection,
    isActive: p.isActive,
    isFeatured: p.isFeatured,
    isNew: p.isNew,
    variants,
    images,
    notes,
    rating:
      reviews.length > 0
        ? Math.round(
            (reviews.reduce((a, r) => a + r.rating, 0) / reviews.length) * 10
          ) / 10
        : 0,
    reviewCount: reviews.length,
    reviews,
    collections: p.collections.map((c) => ({
      id: c.collection.id,
      slug: c.collection.slug,
      name: c.collection.name,
    })),
    breadcrumbs,
    related: related.map((r) => {
      const ui = toUiProduct(r);
      const top = r.category.parent?.slug ?? r.category.slug;
      ui.category =
        top === "mujer" ? "MUJER" : top === "hombre" ? "HOMBRE" : top === "unisex" ? "UNISEX" : "KIT";
      return ui;
    }),
  };
  });
}

/* ---------- Resolución de líneas de pedido (checkout) ---------- */

/**
 * Resuelve una línea del carrito contra el CATÁLOGO normalizado vigente.
 * Acepta el id de CatalogProduct o el slug; la variante se busca por
 * etiqueta de tamaño ("100 ml") o por ml ("100"). Server-side ONLY:
 * el precio SIEMPRE viene de la DB, nunca del cliente (auditoría H1).
 */
export async function resolveCatalogLine(
  productIdOrSlug: string,
  sizeLabel: string
): Promise<{ name: string; sizeLabel: string; price: number } | null> {
  if (isPostgresEnabled())
    return catalogPg.resolveCatalogLinePg(productIdOrSlug, sizeLabel);
  const product = await db.catalogProduct.findFirst({
    where: { OR: [{ id: productIdOrSlug }, { slug: productIdOrSlug }] },
    include: { variants: true },
  });
  if (!product || !product.isActive) return null;

  const wanted = sizeLabel.trim().toLowerCase();
  if (product.variants.length) {
    const size =
      product.variants.find((v) => `${v.sizeMl} ml`.toLowerCase() === wanted) ??
      product.variants.find(
        (v) => String(v.sizeMl) === wanted.replace(/\s*ml$/i, "")
      );
    if (!size) return null;
    return {
      name: product.name,
      sizeLabel: `${size.sizeMl} ml`,
      price: size.price,
    };
  }
  return null;
}

/** Recomendaciones "También te puede gustar": misma familia olfativa. */
export async function getRelatedProducts(
  family: string,
  excludeId: string,
  limit = 4
) {
  if (isPostgresEnabled())
    return catalogPg.getRelatedProductsPg(family, excludeId, limit);
  return db.catalogProduct.findMany({
    where: { isActive: true, family, id: { not: excludeId } },
    include: {
      variants: true,
      images: true,
      reviews: { select: { rating: true } },
      category: { include: { parent: true } },
    },
    take: limit,
    orderBy: { createdAt: "asc" },
  });
}

/* ---------- Búsqueda full-text ---------- */

/**
 * Búsqueda insensible a acentos con typo tolerance, sinónimos, facets y
 * búsqueda por ingrediente. El motor vive en search-index.ts (índice en
 * memoria cacheado); con catálogo grande, SEARCH_ENGINE cambia a
 * Meilisearch definiendo MEILI_HOST + MEILI_API_KEY — misma interfaz.
 */
export interface SearchBackend {
  search(q: string, limit?: number): Promise<CatalogSearchHit[]>;
}

const delegatedSearchBackend: SearchBackend = {
  async search(q, limit = 12) {
    const res = await SEARCH_ENGINE.search(q, limit);
    return res.hits;
  },
};

/** Cambia aquí cuando conectes Meilisearch/Typesense/Algolia. */
export const SEARCH_BACKEND: SearchBackend = delegatedSearchBackend;

/* ---------- Reseñas ---------- */

/**
 * ¿El usuario compró este producto? → orden con pago validado/entregado
 * que incluya el productId en sus items.
 */
export async function hasVerifiedPurchase(
  userId: string,
  productId: string
): Promise<boolean> {
  if (isPostgresEnabled())
    return catalogPg.hasVerifiedPurchasePg(userId, productId);
  const orders = await db.order.findMany({
    where: {
      userId,
      status: { in: ["pago_confirmado", "en_produccion", "EN_TALLER", "LISTO", "ENTREGADO"] },
    },
    select: { items: true },
  });
  return orders.some((o) => {
    try {
      const items = JSON.parse(o.items) as { productId?: string }[];
      return items.some((i) => i.productId === productId);
    } catch {
      return false;
    }
  });
}

export async function addReview(input: {
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
}): Promise<CatalogReview> {
  if (isPostgresEnabled()) return catalogPg.addReviewPg(input);
  const verified = await hasVerifiedPurchase(input.userId, input.productId);
  const row = await db.productReview.create({
    data: {
      productId: input.productId,
      userId: input.userId,
      authorName: input.authorName,
      rating: input.rating,
      title: input.title,
      body: input.body,
      isVerified: verified,
    },
  });
  await invalidateCatalogCache(); // el rating medio cambia en el storefront
  return {
    id: row.id,
    authorName: row.authorName,
    rating: row.rating,
    title: row.title,
    body: row.body,
    isVerified: row.isVerified,
    helpfulCount: row.helpfulCount,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function markReviewHelpful(id: string): Promise<number> {
  if (isPostgresEnabled()) return catalogPg.markReviewHelpfulPg(id);
  const row = await db.productReview.update({
    where: { id },
    data: { helpfulCount: { increment: 1 } },
  });
  return row.helpfulCount; // no afecta caché de catálogo (contador aparte)
}

/* ---------- Colecciones ---------- */

export async function listCollections() {
  if (isPostgresEnabled()) return catalogPg.listCollectionsPg();
  return db.collection.findMany({
    include: { products: { select: { productId: true } } },
    orderBy: { name: "asc" },
  });
}

/* =====================================================================
 * ADMIN · CRUD del catálogo (usado por /admin/productos)
 * ===================================================================== */

export type CatalogProductInput = {
  slug: string;
  sku?: string;
  name: string;
  subtitle?: string;
  brand?: string;
  description: string;
  categoryId: string;
  family: string;
  format: string;
  duration?: string;
  projection?: string;
  isActive?: boolean;
  isFeatured?: boolean;
  isNew?: boolean;
  variants?: {
    sizeMl: number;
    price: number;
    oldPrice?: number | null;
    stock?: number;
    sku?: string;
    barcode?: string | null;
    isDefault?: boolean;
  }[];
  notes?: { noteType: string; ingredient: string; sortOrder?: number }[];
};

export async function createCatalogProduct(input: CatalogProductInput) {
  if (isPostgresEnabled()) return catalogPg.createCatalogProductPg(input);
  const variants = input.variants ?? [];
  const defaultMl =
    variants.find((v) => v.isDefault)?.sizeMl ??
    Math.max(...variants.map((v) => v.sizeMl), 0);
  return withCatalogInvalidation(() =>
    db.catalogProduct.create({
    data: {
      slug: input.slug,
      sku: input.sku ?? buildSku(input.slug, defaultMl),
      name: input.name,
      subtitle: input.subtitle ?? "",
      brand: input.brand ?? "F&U Perfumes",
      description: input.description,
      categoryId: input.categoryId,
      family: input.family,
      format: input.format,
      duration: input.duration ?? "8-10 horas",
      projection: input.projection ?? "Moderada-Alta",
      isActive: input.isActive ?? true,
      isFeatured: input.isFeatured ?? false,
      isNew: input.isNew ?? false,
      variants: {
        create: variants.map((v) => ({
          sizeMl: v.sizeMl,
          price: v.price,
          oldPrice: v.oldPrice ?? null,
          stock: v.stock ?? 0,
          sku: v.sku || buildSku(input.slug, v.sizeMl),
          barcode: v.barcode ?? null,
          isDefault: v.isDefault ?? v.sizeMl === defaultMl,
        })),
      },
      notes: {
        create: (input.notes ?? []).map((n, i) => ({
          noteType: n.noteType,
          ingredient: n.ingredient,
          sortOrder: n.sortOrder ?? i,
        })),
      },
    },
    include: { variants: true, notes: true },
    })
  );
}

export async function updateCatalogProduct(
  id: string,
  patch: Partial<CatalogProductInput>
) {
  if (isPostgresEnabled()) return catalogPg.updateCatalogProductPg(id, patch);
  const data: Record<string, unknown> = {};
  if (patch.slug !== undefined) data.slug = patch.slug;
  if (patch.name !== undefined) data.name = patch.name;
  if (patch.subtitle !== undefined) data.subtitle = patch.subtitle;
  if (patch.brand !== undefined) data.brand = patch.brand;
  if (patch.description !== undefined) data.description = patch.description;
  if (patch.categoryId !== undefined) data.categoryId = patch.categoryId;
  if (patch.family !== undefined) data.family = patch.family;
  if (patch.format !== undefined) data.format = patch.format;
  if (patch.duration !== undefined) data.duration = patch.duration;
  if (patch.projection !== undefined) data.projection = patch.projection;
  if (patch.isActive !== undefined) data.isActive = patch.isActive;
  if (patch.isFeatured !== undefined) data.isFeatured = patch.isFeatured;
  if (patch.isNew !== undefined) data.isNew = patch.isNew;
  return withCatalogInvalidation(() => db.catalogProduct.update({ where: { id }, data }));
}

export async function deleteCatalogProduct(id: string): Promise<boolean> {
  if (isPostgresEnabled()) return catalogPg.deleteCatalogProductPg(id);
  const res = await db.catalogProduct.deleteMany({ where: { id } });
  await invalidateCatalogCache();
  return res.count > 0;
}

/* Variantes */

export async function upsertVariant(input: {
  id?: string;
  productId: string;
  sizeMl: number;
  price: number;
  oldPrice?: number | null;
  stock?: number;
  sku?: string;
  barcode?: string | null;
  isDefault?: boolean;
}) {
  if (isPostgresEnabled()) return catalogPg.upsertVariantPg(input);
  const data = {
    sizeMl: input.sizeMl,
    price: input.price,
    oldPrice: input.oldPrice ?? null,
    stock: input.stock ?? 0,
    barcode: input.barcode ?? null,
    // No se toca isDefault salvo que venga explícito (los PATCH parciales
    // no deben resetear la variante por defecto).
    ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
  };
  if (input.id) {
    return withCatalogInvalidation(() =>
      db.productVariant.update({ where: { id: input.id }, data })
    );
  }
  const product = await db.catalogProduct.findUnique({
    where: { id: input.productId },
    select: { slug: true },
  });
  return withCatalogInvalidation(() =>
    db.productVariant.create({
      data: {
        ...data,
        productId: input.productId,
        sku: input.sku || buildSku(product?.slug ?? "fu", input.sizeMl),
      },
    })
  );
}

export async function deleteVariant(id: string): Promise<boolean> {
  if (isPostgresEnabled()) return catalogPg.deleteVariantPg(id);
  const res = await db.productVariant.deleteMany({ where: { id } });
  await invalidateCatalogCache();
  return res.count > 0;
}

export async function setDefaultVariant(productId: string, variantId: string) {
  if (isPostgresEnabled())
    return catalogPg.setDefaultVariantPg(productId, variantId);
  await db.productVariant.updateMany({
    where: { productId, isDefault: true },
    data: { isDefault: false },
  });
  return withCatalogInvalidation(() =>
    db.productVariant.update({
      where: { id: variantId },
      data: { isDefault: true },
    })
  );
}

/* Imágenes */

export async function addImage(input: {
  productId: string;
  url: string;
  alt?: string;
  makePrimary?: boolean;
}) {
  if (isPostgresEnabled()) return catalogPg.addImagePg(input);
  const count = await db.productImage.count({ where: { productId: input.productId } });
  if (input.makePrimary || count === 0) {
    await db.productImage.updateMany({
      where: { productId: input.productId, isPrimary: true },
      data: { isPrimary: false },
    });
  }
  return withCatalogInvalidation(() =>
    db.productImage.create({
      data: {
        productId: input.productId,
        url: input.url,
        alt: input.alt ?? "",
        sortOrder: count,
        isPrimary: input.makePrimary ?? count === 0,
      },
    })
  );
}

export async function updateImage(
  id: string,
  patch: { url?: string; alt?: string; sortOrder?: number; isPrimary?: boolean }
) {
  if (isPostgresEnabled()) return catalogPg.updateImagePg(id, patch);
  if (patch.isPrimary) {
    const img = await db.productImage.findUnique({ where: { id } });
    if (img) {
      await db.productImage.updateMany({
        where: { productId: img.productId, isPrimary: true },
        data: { isPrimary: false },
      });
    }
  }
  return withCatalogInvalidation(() => db.productImage.update({ where: { id }, data: patch }));
}

export async function deleteImage(id: string): Promise<boolean> {
  if (isPostgresEnabled()) return catalogPg.deleteImagePg(id);
  const res = await db.productImage.deleteMany({ where: { id } });
  await invalidateCatalogCache();
  return res.count > 0;
}

/* Notas — reemplazo atómico del set (editor del admin) */

export async function setNotes(
  productId: string,
  notes: { noteType: string; ingredient: string; sortOrder?: number }[]
) {
  if (isPostgresEnabled()) return catalogPg.setNotesPg(productId, notes);
  await db.productNote.deleteMany({ where: { productId } });
  if (notes.length === 0) {
    await invalidateCatalogCache();
    return;
  }
  await db.productNote.createMany({
    data: notes.map((n, i) => ({
      productId,
      noteType: n.noteType,
      ingredient: n.ingredient.trim().slice(0, 80),
      sortOrder: n.sortOrder ?? i,
    })),
  });
  await invalidateCatalogCache();
}

/* Bulk */

export async function bulkUpdateProducts(
  ids: string[],
  action: "activate" | "deactivate" | "feature" | "unfeature" | "collection",
  collectionId?: string
): Promise<number> {
  if (isPostgresEnabled())
    return catalogPg.bulkUpdateProductsPg(ids, action, collectionId);
  if (ids.length === 0) return 0;
  if (action === "activate" || action === "deactivate") {
    const res = await db.catalogProduct.updateMany({
      where: { id: { in: ids } },
      data: { isActive: action === "activate" },
    });
    await invalidateCatalogCache();
    return res.count;
  }
  if (action === "feature" || action === "unfeature") {
    const res = await db.catalogProduct.updateMany({
      where: { id: { in: ids } },
      data: { isFeatured: action === "feature" },
    });
    await invalidateCatalogCache();
    return res.count;
  }
  if (action === "collection" && collectionId) {
    let n = 0;
    for (const productId of ids) {
      const exists = await db.collectionProduct.findUnique({
        where: {
          collectionId_productId: { collectionId, productId },
        },
      });
      if (!exists) {
        await db.collectionProduct.create({ data: { collectionId, productId } });
        n++;
      }
    }
    await invalidateCatalogCache();
    return n;
  }
  return 0;
}

/* Resumen admin (lista con variantes + stats de stock) */

export async function listAdminCatalog(filters?: {
  q?: string;
  categorySlug?: string;
  family?: string;
  format?: string;
  lowStock?: boolean;
  includeInactive?: boolean;
}): Promise<AdminCatalogProduct[]> {
  if (isPostgresEnabled()) return catalogPg.listAdminCatalogPg(filters);
  const rows = await db.catalogProduct.findMany({
    /* AUDITORÍA B16 — el filtro includeInactive estaba inerte (`{}:{}`);
       sin el flag solo se listan activos, con él todos (respetando el cap). */
    where: filters?.includeInactive ? {} : { isActive: true },
    include: {
      variants: true,
      images: true,
      notes: true,
      reviews: { select: { rating: true } },
      category: { include: { parent: true } },
      collections: { include: { collection: { select: { id: true, name: true } } } },
    },
    orderBy: { name: "asc" },
    take: LIST_ROW_CAP, /* AUDITORÍA B16 */
  });

  const q = filters?.q ? normalizeText(filters.q) : null;
  let out = rows.map((p) => {
    const ui = toUiProduct(p);
    const top = p.category.parent?.slug ?? p.category.slug;
    ui.category =
      top === "mujer" ? "MUJER" : top === "hombre" ? "HOMBRE" : top === "unisex" ? "UNISEX" : "KIT";
    const stocks = p.variants.map((v) => v.stock);
    const minStock = stocks.length ? Math.min(...stocks) : 0;
    return {
      ...ui,
      sku: p.sku,
      brand: p.brand,
      categoryId: p.categoryId,
      categorySlug: top,
      categoryPath: [
        ...(p.category.parent
          ? [{ id: p.category.parent.id, slug: p.category.parent.slug, name: p.category.parent.name }]
          : []),
        { id: p.category.id, slug: p.category.slug, name: p.category.name },
      ],
      minStock,
      totalStock: stocks.reduce((a, b) => a + b, 0),
      lowStock: minStock < 5,
      imagesCount: p.images.length,
      notesCount: p.notes.length,
      collections: p.collections.map((c) => ({
        id: c.collection.id,
        name: c.collection.name,
      })),
      createdAt: p.createdAt.toISOString(),
    } satisfies AdminCatalogProduct;
  });

  if (q) {
    out = out.filter((p) => {
      const hay = normalizeText(
        [
          p.name,
          p.subtitle,
          p.sku,
          p.family,
          p.type,
          p.brand,
          p.categoryPath.map((c) => c.name).join(" "),
        ].join(" ")
      );
      return q.split(/\s+/).every((t) => hay.includes(t));
    });
  }
  if (filters?.categorySlug) {
    out = out.filter((p) => p.categorySlug === filters.categorySlug);
  }
  if (filters?.family) out = out.filter((p) => p.family === filters.family);
  if (filters?.format) out = out.filter((p) => p.type === filters.format);
  if (filters?.lowStock) out = out.filter((p) => p.lowStock);
  return out;
}
