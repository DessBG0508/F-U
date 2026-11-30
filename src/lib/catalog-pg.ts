import { randomUUID } from "crypto";
import { pgQuery, pgQueryRead } from "@/lib/pg";
import { invalidateCatalogCache, LIST_ROW_CAP } from "@/lib/data";
import type {
  AdminCatalogProduct,
  CatalogCategory,
  CatalogCategoryNode,
  CatalogProductInput,
} from "@/lib/catalog";
import type {
  CatalogImage,
  CatalogNotes,
  CatalogProductDetail,
  CatalogReview,
  CatalogVariant,
  Product,
  ProductCategory,
  SizeOption,
} from "@/lib/types";
import { normalizeText } from "@/lib/types";

/**
 * BACKEND POSTGRES del CATÁLOGO NORMALIZADO — F&U Perfumes.
 *
 * Implementación SQL (Supabase vía pg pool, src/lib/pg.ts) de TODA la capa
 * de catálogo que vive en src/lib/catalog.ts con Prisma/SQLite. Misma
 * interfaz y MISMAS formas de retorno (camelCase, JSON-safe): catalog.ts
 * enruta a este módulo cuando isPostgresEnabled() (SUPABASE_DB_URL en .env).
 *
 * Tablas (supabase/schema.sql — columnas snake_case):
 *   categories · catalog_products · product_variants · product_images ·
 *   product_notes · product_reviews · collections · collection_products.
 *
 * Reglas del módulo:
 *  · SQL SIEMPRE parametrizado ($1, $2…) — cero concatenación de valores.
 *  · LECTURAS del storefront → pgQueryRead (réplica si existe);
 *    lecturas dentro de un flujo de escritura → pgQuery (consistencia
 *    read-your-write, ver pg.ts) y toda ESCRITURA → pgQuery.
 *  · Fechas → .toISOString() (JSON-safe); booleans/ints de PG llegan nativos.
 *  · Toda mutación llama a invalidateCatalogCache() al final (igual que la
 *    versión Prisma) para que catálogo + índice de búsqueda se refresquen.
 */

/* =====================================================================
 * TIPOS DE FILA (snake_case, tal cual llegan de postgres)
 * ===================================================================== */

type PgProductJoinedRow = {
  // catalog_products
  id: string;
  sku: string;
  slug: string;
  name: string;
  subtitle: string;
  brand: string;
  description: string;
  category_id: string;
  family: string;
  format: string;
  duration: string;
  projection: string;
  is_active: boolean;
  is_featured: boolean;
  is_new: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  // categorías unidas (alias para evitar colisión de columnas)
  cat_id: string;
  cat_slug: string;
  cat_name: string;
  cat_parent_id: string | null;
  parent_id: string | null;
  parent_slug: string | null;
  parent_name: string | null;
};

type PgProductFlatRow = {
  id: string;
  sku: string;
  slug: string;
  name: string;
  subtitle: string;
  brand: string;
  description: string;
  category_id: string;
  family: string;
  format: string;
  duration: string;
  projection: string;
  is_active: boolean;
  is_featured: boolean;
  is_new: boolean;
  created_at: Date | string;
  updated_at: Date | string;
};

type PgVariantRow = {
  id: string;
  product_id: string;
  size_ml: number;
  price: number;
  old_price: number | null;
  stock: number;
  sku: string;
  barcode: string | null;
  is_default: boolean;
};

type PgImageRow = {
  id: string;
  product_id: string;
  url: string;
  alt: string;
  sort_order: number;
  is_primary: boolean;
};

type PgNoteRow = {
  id: string;
  product_id: string;
  note_type: string;
  ingredient: string;
  sort_order: number;
};

type PgReviewRow = {
  id: string;
  product_id: string;
  user_id: string | null;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  is_verified: boolean;
  helpful_count: number;
  created_at: Date | string;
};

type PgCategoryRow = {
  id: string;
  slug: string;
  name: string;
  theme_color: string;
  parent_id: string | null;
  sort_order: number;
  is_virtual: boolean;
};

/* =====================================================================
 * FILAS "SHAPED" — equivalentes al include de Prisma (camelCase, anidadas)
 * para que el mapeo a UI sea idéntico al de catalog.ts.
 * ===================================================================== */

type ShapedVariant = {
  id: string;
  productId: string;
  sizeMl: number;
  price: number;
  oldPrice: number | null;
  stock: number;
  sku: string;
  barcode: string | null;
  isDefault: boolean;
};

type ShapedImage = {
  id: string;
  productId: string;
  url: string;
  alt: string;
  sortOrder: number;
  isPrimary: boolean;
};

type ShapedNote = {
  id: string;
  productId: string;
  noteType: string;
  ingredient: string;
  sortOrder: number;
};

type ShapedCategory = {
  id: string;
  slug: string;
  name: string;
  parentId: string | null;
  parent: { id: string; slug: string; name: string } | null;
};

type ShapedProduct = {
  id: string;
  sku: string;
  slug: string;
  name: string;
  subtitle: string;
  brand: string;
  description: string;
  categoryId: string;
  family: string;
  format: string;
  duration: string;
  projection: string;
  isActive: boolean;
  isFeatured: boolean;
  isNew: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
  variants: ShapedVariant[];
  images: ShapedImage[];
  notes: ShapedNote[];
  reviews: { rating: number }[];
  collections: { collection: { id: string; slug: string; name: string } }[];
  category: ShapedCategory;
};

/* ---------- Utilidades ---------- */

/** Fecha PG (Date o string) → ISO string JSON-safe. */
function iso(d: Date | string | null | undefined): string {
  if (!d) return new Date(0).toISOString();
  return (d instanceof Date ? d : new Date(d)).toISOString();
}

/**
 * Límite SQL validado: solo enteros positivos, techo LIST_ROW_CAP
 * (AUDITORÍA B16 — sin LIMIT dinámico sin validar).
 */
function sqlLimit(limit: number | undefined, fallback: number): string {
  const v =
    typeof limit === "number" && Number.isInteger(limit) && limit > 0
      ? Math.min(limit, LIST_ROW_CAP)
      : fallback;
  return `limit ${Math.max(1, v)}`;
}

/** Traduce violaciones de unicidad PG al mensaje que esperan las rutas
 * admin (`msg.includes("Unique constraint")` → 400 en vez de 500). */
function translateUniqueError(error: unknown): never {
  const msg = error instanceof Error ? error.message : String(error);
  if (/duplicate key value|unique constraint/i.test(msg)) {
    throw new Error(`Unique constraint violated: ${msg}`);
  }
  throw error instanceof Error ? error : new Error(msg);
}

const slugToken = (s: string) =>
  normalizeText(s)
    .replace(/[^a-z0-9]+/g, "")
    .toUpperCase()
    .slice(0, 8);

/** MISMA regla de SKU que catalog.ts (FU-XXXX-000). */
function buildSku(slug: string, sizeMl: number): string {
  return `FU-${slugToken(slug)}-${String(sizeMl).padStart(3, "0")}`;
}

async function withCatalogInvalidation<T>(fn: () => Promise<T>): Promise<T> {
  const result = await fn();
  await invalidateCatalogCache();
  return result;
}

/* =====================================================================
 * MAPEO A LA FICHA UI (Product) — réplica exacta de toUiProduct
 * ===================================================================== */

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
    notes: { sortOrder: number; noteType: string; ingredient: string }[];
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
  /* Notas olfativas (product_notes → strings UI " · "). El loader solo
   * las trae cuando el caller pide opts.notes; sin datos quedan vacías. */
  const sortedNotes = [...p.notes].sort((a, b) => a.sortOrder - b.sortOrder);
  const joinNotes = (kind: string): string =>
    sortedNotes
      .filter((n) => n.noteType === kind)
      .map((n) => n.ingredient)
      .join(" · ");
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    subtitle: p.subtitle,
    category: "MUJER", // se sobreescribe por el llamador si necesita
    family: p.family,
    type: p.format,
    description: p.description,
    notesTop: joinNotes("salida"),
    notesHeart: joinNotes("corazon"),
    notesBase: joinNotes("fondo"),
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

/** Slug de la categoría TOP (padre) o la propia si no tiene padre. */
function topSlugOf(p: ShapedProduct): string {
  return p.category.parent?.slug ?? p.category.slug;
}

function categoryFromTop(top: string): ProductCategory {
  return top === "mujer"
    ? "MUJER"
    : top === "hombre"
      ? "HOMBRE"
      : top === "unisex"
        ? "UNISEX"
        : "KIT";
}

/* ---------- Mapeadores fila PG → objeto camelCase ---------- */

function mapVariant(r: PgVariantRow): ShapedVariant {
  return {
    id: r.id,
    productId: r.product_id,
    sizeMl: r.size_ml,
    price: r.price,
    oldPrice: r.old_price,
    stock: r.stock,
    sku: r.sku,
    barcode: r.barcode,
    isDefault: r.is_default,
  };
}

function mapImage(r: PgImageRow): ShapedImage {
  return {
    id: r.id,
    productId: r.product_id,
    url: r.url,
    alt: r.alt,
    sortOrder: r.sort_order,
    isPrimary: r.is_primary,
  };
}

function mapNote(r: PgNoteRow): ShapedNote {
  return {
    id: r.id,
    productId: r.product_id,
    noteType: r.note_type,
    ingredient: r.ingredient,
    sortOrder: r.sort_order,
  };
}

function mapReview(r: PgReviewRow): CatalogReview {
  return {
    id: r.id,
    authorName: r.author_name,
    rating: r.rating,
    title: r.title,
    body: r.body,
    isVerified: r.is_verified,
    helpfulCount: r.helpful_count,
    createdAt: iso(r.created_at),
  };
}

function mapProductFlat(r: PgProductFlatRow): {
  id: string;
  sku: string;
  slug: string;
  name: string;
  subtitle: string;
  brand: string;
  description: string;
  categoryId: string;
  family: string;
  format: string;
  duration: string;
  projection: string;
  isActive: boolean;
  isFeatured: boolean;
  isNew: boolean;
  createdAt: string;
  updatedAt: string;
} {
  return {
    id: r.id,
    sku: r.sku,
    slug: r.slug,
    name: r.name,
    subtitle: r.subtitle,
    brand: r.brand,
    description: r.description,
    categoryId: r.category_id,
    family: r.family,
    format: r.format,
    duration: r.duration,
    projection: r.projection,
    isActive: r.is_active,
    isFeatured: r.is_featured,
    isNew: r.is_new,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

/* =====================================================================
 * CARGADOR DE PRODUCTOS "SHAPED" — filas equivalentes al include de
 * Prisma (variants + images + reviews + notes + collections + category
 * con parent). 1 query principal + N queries batch por product_id
 * (sin N+1: `where product_id = any($1::text[])`).
 * ===================================================================== */

const PRODUCT_SELECT = `select p.*,
       c.id   as cat_id,
       c.slug as cat_slug,
       c.name as cat_name,
       c.parent_id as cat_parent_id,
       pc.id   as parent_id,
       pc.slug as parent_slug,
       pc.name as parent_name
  from catalog_products p
  join categories c on c.id = p.category_id
  left join categories pc on pc.id = c.parent_id`;

async function loadShapedProducts(
  whereSql: string,
  params: unknown[],
  orderBySql: string,
  limit?: number,
  opts?: { notes?: boolean; collections?: boolean }
): Promise<ShapedProduct[]> {
  const sql = [
    PRODUCT_SELECT,
    whereSql,
    orderBySql,
    limit !== undefined ? sqlLimit(limit, LIST_ROW_CAP) : "",
  ]
    .filter((s) => s !== "")
    .join(" ");

  const rows = await pgQueryRead<PgProductJoinedRow>(sql, params);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);

  const [variantRows, imageRows, reviewRows, noteRows, collectionRows] =
    await Promise.all([
      pgQueryRead<PgVariantRow>(
        `select * from product_variants where product_id = any($1::text[]) order by size_ml asc`,
        [ids]
      ),
      pgQueryRead<PgImageRow>(
        `select * from product_images where product_id = any($1::text[]) order by sort_order asc, is_primary desc`,
        [ids]
      ),
      pgQueryRead<{ product_id: string; rating: number }>(
        `select product_id, rating from product_reviews where product_id = any($1::text[])`,
        [ids]
      ),
      opts?.notes
        ? pgQueryRead<PgNoteRow>(
            `select * from product_notes where product_id = any($1::text[]) order by sort_order asc`,
            [ids]
          )
        : Promise.resolve([] as PgNoteRow[]),
      opts?.collections
        ? pgQueryRead<{ product_id: string; id: string; slug: string; name: string }>(
            `select cp.product_id, c.id, c.slug, c.name
               from collection_products cp
               join collections c on c.id = cp.collection_id
              where cp.product_id = any($1::text[])`,
            [ids]
          )
        : Promise.resolve([] as { product_id: string; id: string; slug: string; name: string }[]),
    ]);

  const variantsBy = new Map<string, ShapedVariant[]>();
  for (const r of variantRows) {
    const list = variantsBy.get(r.product_id) ?? [];
    list.push(mapVariant(r));
    variantsBy.set(r.product_id, list);
  }
  const imagesBy = new Map<string, ShapedImage[]>();
  for (const r of imageRows) {
    const list = imagesBy.get(r.product_id) ?? [];
    list.push(mapImage(r));
    imagesBy.set(r.product_id, list);
  }
  const reviewsBy = new Map<string, number[]>();
  for (const r of reviewRows) {
    const list = reviewsBy.get(r.product_id) ?? [];
    list.push(r.rating);
    reviewsBy.set(r.product_id, list);
  }
  const notesBy = new Map<string, ShapedNote[]>();
  for (const r of noteRows) {
    const list = notesBy.get(r.product_id) ?? [];
    list.push(mapNote(r));
    notesBy.set(r.product_id, list);
  }
  const collectionsBy = new Map<
    string,
    { collection: { id: string; slug: string; name: string } }[]
  >();
  for (const r of collectionRows) {
    const list = collectionsBy.get(r.product_id) ?? [];
    list.push({ collection: { id: r.id, slug: r.slug, name: r.name } });
    collectionsBy.set(r.product_id, list);
  }

  return rows.map((r) => ({
    id: r.id,
    sku: r.sku,
    slug: r.slug,
    name: r.name,
    subtitle: r.subtitle,
    brand: r.brand,
    description: r.description,
    categoryId: r.category_id,
    family: r.family,
    format: r.format,
    duration: r.duration,
    projection: r.projection,
    isActive: r.is_active,
    isFeatured: r.is_featured,
    isNew: r.is_new,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    variants: variantsBy.get(r.id) ?? [],
    images: imagesBy.get(r.id) ?? [],
    notes: notesBy.get(r.id) ?? [],
    reviews: (reviewsBy.get(r.id) ?? []).map((rating) => ({ rating })),
    collections: collectionsBy.get(r.id) ?? [],
    category: {
      id: r.cat_id,
      slug: r.cat_slug,
      name: r.cat_name,
      parentId: r.cat_parent_id,
      parent:
        r.parent_id && r.parent_slug && r.parent_name
          ? { id: r.parent_id, slug: r.parent_slug, name: r.parent_name }
          : null,
    },
  }));
}

/* =====================================================================
 * LISTADOS DEL STOREFRONT (home, categorías, filtrado client-side)
 * ===================================================================== */

/** Productos visibles en la tienda (solo activos) con variantes y stock.
 * notes: true — la home/páginas de categoría muestran notas y ofertas:
 * sin notas el bloque "Acorde" queda vacío y isOffer no tiene old_price. */
export async function getCatalogProductsPg(): Promise<Product[]> {
  const rows = await loadShapedProducts(
    `where p.is_active = true`,
    [],
    `order by p.created_at asc`,
    LIST_ROW_CAP, /* AUDITORÍA B16 */
    { notes: true }
  );
  return rows.map((p) => ({
    ...toUiProduct(p),
    category: categoryFromTop(topSlugOf(p)),
  }));
}

/** Solo los desactivados (compatibilidad con vistas antiguas). */
export async function getInactiveProductsPg(): Promise<Product[]> {
  const rows = await loadShapedProducts(
    `where p.is_active = false`,
    [],
    `order by p.created_at asc`,
    LIST_ROW_CAP,
    { notes: true }
  );
  return rows.map((p) => ({
    ...toUiProduct(p),
    category: categoryFromTop(topSlugOf(p)),
  }));
}

/* =====================================================================
 * DETALLE /producto/[slug]
 * ===================================================================== */

export async function getCatalogProductBySlugPg(
  slug: string,
  includeInactive = false
): Promise<CatalogProductDetail | null> {
  const rows = await loadShapedProducts(
    `where p.slug = $1`,
    [slug],
    `order by p.created_at asc`,
    1,
    { notes: true, collections: true }
  );
  const p = rows[0];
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

  // Reseñas completas (el loader batch solo trae el rating para listas).
  const reviewRows = await pgQueryRead<PgReviewRow>(
    `select * from product_reviews where product_id = $1 order by created_at desc`,
    [p.id]
  );
  const reviews: CatalogReview[] = reviewRows.map(mapReview);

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

  const related = await getRelatedProductsPg(p.family, p.id, 4);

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
    related: related.map((r) => ({
      ...toUiProduct(r),
      category: categoryFromTop(r.category.parent?.slug ?? r.category.slug),
    })),
  };
}

/* =====================================================================
 * ÁRBOL DE CATEGORÍAS (navegación + admin)
 * ===================================================================== */

export async function getCategoryTreePg(): Promise<CatalogCategoryNode[]> {
  const rows = await pgQueryRead<
    PgCategoryRow & { product_count: number }
  >(
    `select c.*, (select count(*)::int from catalog_products p where p.category_id = c.id) as product_count
       from categories c
      order by c.sort_order asc`
  );
  const all: CatalogCategory[] = rows.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    themeColor: c.theme_color,
    parentId: c.parent_id,
    sortOrder: c.sort_order,
    isVirtual: c.is_virtual,
  }));
  const tops = all.filter((c) => !c.parentId);
  return tops.map((t) => ({
    ...t,
    parentId: null,
    productCount: rows.find((r) => r.id === t.id)?.product_count ?? 0,
    children: all
      .filter((c) => c.parentId === t.id)
      .map((c) => ({
        ...c,
        productCount: rows.find((r) => r.id === c.id)?.product_count ?? 0,
        children: [],
      })),
  }));
}

/* =====================================================================
 * RECOMENDACIONES "También te puede gustar" — filas crudas equivalentes
 * al include de Prisma (las mapea el llamador con toUiProduct).
 * ===================================================================== */

export async function getRelatedProductsPg(
  family: string,
  excludeId: string,
  limit = 4
): Promise<ShapedProduct[]> {
  return loadShapedProducts(
    `where p.is_active = true and p.family = $1 and p.id <> $2`,
    [family, excludeId],
    `order by p.created_at asc`,
    limit
  );
}

/* =====================================================================
 * RESOLUCIÓN DE LÍNEAS DE PEDIDO (checkout) — CRÍTICO
 * El precio SIEMPRE viene de la DB, nunca del cliente (auditoría H1).
 * ===================================================================== */

export async function resolveCatalogLinePg(
  productIdOrSlug: string,
  sizeLabel: string
): Promise<{ name: string; sizeLabel: string; price: number } | null> {
  const productRows = await pgQueryRead<
    { id: string; name: string; is_active: boolean } & Record<string, unknown>
  >(
    `select id, name, is_active from catalog_products where (id = $1 or slug = $1) limit 1`,
    [productIdOrSlug]
  );
  const product = productRows[0];
  if (!product || !product.is_active) return null;

  const variantRows = await pgQueryRead<{ size_ml: number; price: number }>(
    `select size_ml, price from product_variants where product_id = $1`,
    [product.id]
  );
  if (variantRows.length === 0) return null;

  const wanted = sizeLabel.trim().toLowerCase();
  const size =
    variantRows.find((v) => `${v.size_ml} ml`.toLowerCase() === wanted) ??
    variantRows.find((v) => String(v.size_ml) === wanted.replace(/\s*ml$/i, ""));
  if (!size) return null;
  return {
    name: product.name,
    sizeLabel: `${size.size_ml} ml`,
    price: size.price,
  };
}

/* =====================================================================
 * RESEÑAS — compra verificada + alta + "útil"
 * ===================================================================== */

const VERIFIED_ORDER_STATUSES = [
  "pago_confirmado",
  "en_produccion",
  "EN_TALLER",
  "LISTO",
  "ENTREGADO",
] as const;

/** ¿El usuario compró este producto? → orden pagada/entregada que incluya
 * el productId en sus items (JSON jsonb en postgres). */
export async function hasVerifiedPurchasePg(
  userId: string,
  productId: string
): Promise<boolean> {
  const orders = await pgQueryRead<{ items: unknown }>(
    `select items from orders where user_id = $1 and status = any($2::text[])`,
    [userId, VERIFIED_ORDER_STATUSES as unknown as string[]]
  );
  return orders.some((o) => {
    try {
      // jsonb llega ya parseado como objeto; si llegara como string (texto),
      // se parsea — mismo contrato que la versión Prisma (items es JSON).
      const items = (
        typeof o.items === "string" ? JSON.parse(o.items) : o.items
      ) as { productId?: string }[];
      return Array.isArray(items) && items.some((i) => i.productId === productId);
    } catch {
      return false;
    }
  });
}

export async function addReviewPg(input: {
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
}): Promise<CatalogReview> {
  const verified = await hasVerifiedPurchasePg(input.userId, input.productId);
  let row: PgReviewRow;
  try {
    const rows = await pgQuery<PgReviewRow>(
      `insert into product_reviews
         (id, product_id, user_id, author_name, rating, title, body, is_verified)
       values ($1,$2,$3,$4,$5,$6,$7,$8)
       returning *`,
      [
        randomUUID(),
        input.productId,
        input.userId,
        input.authorName,
        input.rating,
        input.title,
        input.body,
        verified,
      ]
    );
    row = rows[0];
  } catch (error) {
    translateUniqueError(error);
  }
  await invalidateCatalogCache(); // el rating medio cambia en el storefront
  return mapReview(row);
}

export async function markReviewHelpfulPg(id: string): Promise<number> {
  const rows = await pgQuery<{ helpful_count: number }>(
    `update product_reviews set helpful_count = helpful_count + 1 where id = $1 returning helpful_count`,
    [id]
  );
  if (rows.length === 0) throw new Error("Reseña no encontrada");
  return rows[0].helpful_count; // no afecta caché de catálogo (contador aparte)
}

/* =====================================================================
 * COLECCIONES — misma forma que db.collection.findMany con include
 * ===================================================================== */

export async function listCollectionsPg(): Promise<
  {
    id: string;
    slug: string;
    name: string;
    description: string;
    bannerUrl: string;
    products: { productId: string }[];
  }[]
> {
  const collections = await pgQueryRead<{
    id: string;
    slug: string;
    name: string;
    description: string;
    banner_url: string;
  }>(`select id, slug, name, description, banner_url from collections order by name asc`);
  const links = await pgQueryRead<{ collection_id: string; product_id: string }>(
    `select collection_id, product_id from collection_products`
  );
  return collections.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description,
    bannerUrl: c.banner_url,
    products: links
      .filter((l) => l.collection_id === c.id)
      .map((l) => ({ productId: l.product_id })),
  }));
}

/* =====================================================================
 * CATEGORÍAS — UPSERT (seed del árbol y subcategorías por familia)
 * ===================================================================== */

export async function ensureCategoriesPg(): Promise<void> {
  const tops: [string, string, string, number][] = [
    ["mujer", "Mujer", "#b89968", 1],
    ["hombre", "Hombre", "#8b8b8b", 2],
    ["unisex", "Unisex", "#2563eb", 3],
    ["kits", "Kits", "#e8c5c0", 4],
    ["novedades", "Novedades", "#d4af37", 5],
    ["ofertas", "Ofertas", "#8b6f47", 6],
  ];
  for (const [slug, name, color, order] of tops) {
    await pgQuery(
      `insert into categories (id, slug, name, theme_color, sort_order, is_virtual)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (slug) do update
         set name = excluded.name,
             theme_color = excluded.theme_color,
             sort_order = excluded.sort_order`,
      [randomUUID(), slug, name, color, order, slug === "novedades" || slug === "ofertas"]
    );
  }
}

/** Crea (si falta) la subcategoría `${genero}-${familia}` y devuelve su id. */
export async function ensureFamilyCategoryPg(
  topSlug: string,
  familySlug: string,
  familyName: string
): Promise<string> {
  // Lecturas dentro del flujo de escritura → pool primario (consistencia).
  const topRows = await pgQuery<PgCategoryRow>(
    `select * from categories where slug = $1 limit 1`,
    [topSlug]
  );
  const top = topRows[0];
  if (!top) throw new Error(`Categoría ${topSlug} no existe`);
  const leafSlug = `${topSlug}-${familySlug}`;
  const existing = await pgQuery<{ id: string }>(
    `select id from categories where slug = $1 limit 1`,
    [leafSlug]
  );
  if (existing[0]) return existing[0].id;
  const inserted = await pgQuery<{ id: string }>(
    `insert into categories (id, slug, name, theme_color, parent_id, sort_order, is_virtual)
     values ($1,$2,$3,$4,$5,10,false)
     on conflict (slug) do nothing
     returning id`,
    [randomUUID(), leafSlug, familyName, top.theme_color, top.id]
  );
  if (inserted[0]) return inserted[0].id;
  const again = await pgQuery<{ id: string }>(
    `select id from categories where slug = $1 limit 1`,
    [leafSlug]
  );
  if (!again[0]) throw new Error(`No se pudo crear la categoría ${leafSlug}`);
  return again[0].id;
}

/* =====================================================================
 * ADMIN · CRUD del catálogo (usado por /admin/productos)
 * ===================================================================== */

export async function createCatalogProductPg(input: CatalogProductInput) {
  const variants = input.variants ?? [];
  const defaultMl =
    variants.find((v) => v.isDefault)?.sizeMl ??
    Math.max(...variants.map((v) => v.sizeMl), 0);
  return withCatalogInvalidation(async () => {
    try {
      const productId = randomUUID();
      const productRows = await pgQuery<PgProductFlatRow>(
        `insert into catalog_products
           (id, sku, slug, name, subtitle, brand, description, category_id,
            family, format, duration, projection, is_active, is_featured, is_new)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         returning *`,
        [
          productId,
          input.sku ?? buildSku(input.slug, defaultMl),
          input.slug,
          input.name,
          input.subtitle ?? "",
          input.brand ?? "F&U Perfumes",
          input.description,
          input.categoryId,
          input.family,
          input.format,
          input.duration ?? "8-10 horas",
          input.projection ?? "Moderada-Alta",
          input.isActive ?? true,
          input.isFeatured ?? false,
          input.isNew ?? false,
        ]
      );

      const variantRows: ShapedVariant[] = [];
      for (const v of variants) {
        const rows = await pgQuery<PgVariantRow>(
          `insert into product_variants
             (id, product_id, size_ml, price, old_price, stock, sku, barcode, is_default)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           returning *`,
          [
            randomUUID(),
            productId,
            v.sizeMl,
            v.price,
            v.oldPrice ?? null,
            v.stock ?? 0,
            v.sku || buildSku(input.slug, v.sizeMl),
            v.barcode ?? null,
            v.isDefault ?? v.sizeMl === defaultMl,
          ]
        );
        variantRows.push(mapVariant(rows[0]));
      }

      const noteRows: ShapedNote[] = [];
      const notes = input.notes ?? [];
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i];
        const rows = await pgQuery<PgNoteRow>(
          `insert into product_notes (id, product_id, note_type, ingredient, sort_order)
           values ($1,$2,$3,$4,$5)
           returning *`,
          [randomUUID(), productId, n.noteType, n.ingredient, n.sortOrder ?? i]
        );
        noteRows.push(mapNote(rows[0]));
      }

      return {
        ...mapProductFlat(productRows[0]),
        variants: variantRows,
        notes: noteRows,
      };
    } catch (error) {
      translateUniqueError(error);
    }
  });
}

export async function updateCatalogProductPg(
  id: string,
  patch: Partial<CatalogProductInput>
) {
  const colMap: Record<string, string> = {
    slug: "slug",
    name: "name",
    subtitle: "subtitle",
    brand: "brand",
    description: "description",
    categoryId: "category_id",
    family: "family",
    format: "format",
    duration: "duration",
    projection: "projection",
    isActive: "is_active",
    isFeatured: "is_featured",
    isNew: "is_new",
  };
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [key, col] of Object.entries(colMap)) {
    const value = (patch as Record<string, unknown>)[key];
    if (value !== undefined) {
      params.push(value);
      sets.push(`${col} = $${params.length}`);
    }
  }
  return withCatalogInvalidation(async () => {
    if (sets.length === 0) {
      // Sin campos que actualizar: se devuelve la fila tal cual (o null).
      const rows = await pgQuery<PgProductFlatRow>(
        `select * from catalog_products where id = $1 limit 1`,
        [id]
      );
      return rows[0] ? mapProductFlat(rows[0]) : null;
    }
    params.push(id);
    const rows = await pgQuery<PgProductFlatRow>(
      `update catalog_products set ${sets.join(", ")}, updated_at = now()
        where id = $${params.length}
        returning *`,
      params
    );
    return rows[0] ? mapProductFlat(rows[0]) : null;
  });
}

export async function deleteCatalogProductPg(id: string): Promise<boolean> {
  const rows = await pgQuery<{ id: string }>(
    `delete from catalog_products where id = $1 returning id`,
    [id]
  );
  await invalidateCatalogCache();
  return rows.length > 0;
}

/* ---------- Variantes ---------- */

export async function upsertVariantPg(input: {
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
  return withCatalogInvalidation(async () => {
    try {
      if (input.id) {
        // UPDATE parcial: no se toca is_default salvo que venga explícito
        // (los PATCH parciales no deben resetear la variante por defecto).
        const sets: string[] = [];
        const params: unknown[] = [];
        const push = (col: string, value: unknown) => {
          params.push(value);
          sets.push(`${col} = $${params.length}`);
        };
        push("size_ml", input.sizeMl);
        push("price", input.price);
        push("old_price", input.oldPrice ?? null);
        push("stock", input.stock ?? 0);
        push("barcode", input.barcode ?? null);
        if (input.isDefault !== undefined) push("is_default", input.isDefault);
        params.push(input.id);
        const rows = await pgQuery<PgVariantRow>(
          `update product_variants set ${sets.join(", ")} where id = $${params.length} returning *`,
          params
        );
        if (!rows[0]) throw new Error("Variante no encontrada");
        return mapVariant(rows[0]);
      }
      const productRows = await pgQuery<{ slug: string }>(
        `select slug from catalog_products where id = $1 limit 1`,
        [input.productId]
      );
      const rows = await pgQuery<PgVariantRow>(
        `insert into product_variants
           (id, product_id, size_ml, price, old_price, stock, sku, barcode, is_default)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         returning *`,
        [
          randomUUID(),
          input.productId,
          input.sizeMl,
          input.price,
          input.oldPrice ?? null,
          input.stock ?? 0,
          input.sku || buildSku(productRows[0]?.slug ?? "fu", input.sizeMl),
          input.barcode ?? null,
          input.isDefault ?? false,
        ]
      );
      return mapVariant(rows[0]);
    } catch (error) {
      translateUniqueError(error);
    }
  });
}

export async function deleteVariantPg(id: string): Promise<boolean> {
  const rows = await pgQuery<{ id: string }>(
    `delete from product_variants where id = $1 returning id`,
    [id]
  );
  await invalidateCatalogCache();
  return rows.length > 0;
}

export async function setDefaultVariantPg(productId: string, variantId: string) {
  await pgQuery(
    `update product_variants set is_default = false where product_id = $1 and is_default = true`,
    [productId]
  );
  return withCatalogInvalidation(async () => {
    const rows = await pgQuery<PgVariantRow>(
      `update product_variants set is_default = true where id = $1 returning *`,
      [variantId]
    );
    if (!rows[0]) throw new Error("Variante no encontrada");
    return mapVariant(rows[0]);
  });
}

/* ---------- Imágenes ---------- */

export async function addImagePg(input: {
  productId: string;
  url: string;
  alt?: string;
  makePrimary?: boolean;
}) {
  const countRows = await pgQuery<{ n: number }>(
    `select count(*)::int as n from product_images where product_id = $1`,
    [input.productId]
  );
  const count = countRows[0]?.n ?? 0;
  if (input.makePrimary || count === 0) {
    await pgQuery(
      `update product_images set is_primary = false where product_id = $1 and is_primary = true`,
      [input.productId]
    );
  }
  return withCatalogInvalidation(async () => {
    const rows = await pgQuery<PgImageRow>(
      `insert into product_images (id, product_id, url, alt, sort_order, is_primary)
       values ($1,$2,$3,$4,$5,$6)
       returning *`,
      [
        randomUUID(),
        input.productId,
        input.url,
        input.alt ?? "",
        count,
        input.makePrimary ?? count === 0,
      ]
    );
    return mapImage(rows[0]);
  });
}

export async function updateImagePg(
  id: string,
  patch: { url?: string; alt?: string; sortOrder?: number; isPrimary?: boolean }
) {
  return withCatalogInvalidation(async () => {
    if (patch.isPrimary) {
      const imgRows = await pgQuery<{ product_id: string }>(
        `select product_id from product_images where id = $1 limit 1`,
        [id]
      );
      if (imgRows[0]) {
        await pgQuery(
          `update product_images set is_primary = false where product_id = $1 and is_primary = true`,
          [imgRows[0].product_id]
        );
      }
    }
    const colMap: Record<string, string> = {
      url: "url",
      alt: "alt",
      sortOrder: "sort_order",
      isPrimary: "is_primary",
    };
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, col] of Object.entries(colMap)) {
      const value = (patch as Record<string, unknown>)[key];
      if (value !== undefined) {
        params.push(value);
        sets.push(`${col} = $${params.length}`);
      }
    }
    if (sets.length === 0) {
      const rows = await pgQuery<PgImageRow>(
        `select * from product_images where id = $1 limit 1`,
        [id]
      );
      if (!rows[0]) throw new Error("Imagen no encontrada");
      return mapImage(rows[0]);
    }
    params.push(id);
    const rows = await pgQuery<PgImageRow>(
      `update product_images set ${sets.join(", ")} where id = $${params.length} returning *`,
      params
    );
    if (!rows[0]) throw new Error("Imagen no encontrada");
    return mapImage(rows[0]);
  });
}

export async function deleteImagePg(id: string): Promise<boolean> {
  const rows = await pgQuery<{ id: string }>(
    `delete from product_images where id = $1 returning id`,
    [id]
  );
  await invalidateCatalogCache();
  return rows.length > 0;
}

/* ---------- Notas — reemplazo atómico del set (editor del admin) ---------- */

export async function setNotesPg(
  productId: string,
  notes: { noteType: string; ingredient: string; sortOrder?: number }[]
): Promise<void> {
  await pgQuery(`delete from product_notes where product_id = $1`, [productId]);
  if (notes.length === 0) {
    await invalidateCatalogCache();
    return;
  }
  // INSERT batch multi-fila, todo parametrizado ($1..$5n).
  const values: string[] = [];
  const params: unknown[] = [];
  notes.forEach((n, i) => {
    const base = i * 5;
    values.push(`($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5})`);
    params.push(
      randomUUID(),
      productId,
      n.noteType,
      n.ingredient.trim().slice(0, 80),
      n.sortOrder ?? i
    );
  });
  await pgQuery(
    `insert into product_notes (id, product_id, note_type, ingredient, sort_order)
     values ${values.join(", ")}`,
    params
  );
  await invalidateCatalogCache();
}

/* ---------- Bulk ---------- */

export async function bulkUpdateProductsPg(
  ids: string[],
  action: "activate" | "deactivate" | "feature" | "unfeature" | "collection",
  collectionId?: string
): Promise<number> {
  if (ids.length === 0) return 0;
  if (action === "activate" || action === "deactivate") {
    const rows = await pgQuery<{ id: string }>(
      `update catalog_products set is_active = $1, updated_at = now()
        where id = any($2::text[])
        returning id`,
      [action === "activate", ids]
    );
    await invalidateCatalogCache();
    return rows.length;
  }
  if (action === "feature" || action === "unfeature") {
    const rows = await pgQuery<{ id: string }>(
      `update catalog_products set is_featured = $1, updated_at = now()
        where id = any($2::text[])
        returning id`,
      [action === "feature", ids]
    );
    await invalidateCatalogCache();
    return rows.length;
  }
  if (action === "collection" && collectionId) {
    // INSERT ... SELECT con unnest: dedupe atómico vía PK compuesta.
    const rows = await pgQuery<{ product_id: string }>(
      `insert into collection_products (collection_id, product_id)
       select $1, t.x from unnest($2::text[]) as t(x)
       on conflict (collection_id, product_id) do nothing
       returning product_id`,
      [collectionId, ids]
    );
    await invalidateCatalogCache();
    return rows.length;
  }
  return 0;
}

/* ---------- Resumen admin (lista con variantes + stats de stock) ---------- */

export async function listAdminCatalogPg(filters?: {
  q?: string;
  categorySlug?: string;
  family?: string;
  format?: string;
  lowStock?: boolean;
  includeInactive?: boolean;
}): Promise<AdminCatalogProduct[]> {
  const rows = await loadShapedProducts(
    filters?.includeInactive ? `` : `where p.is_active = true`,
    [],
    `order by p.name asc`,
    LIST_ROW_CAP /* AUDITORÍA B16 */,
    { notes: true, collections: true }
  );

  const q = filters?.q ? normalizeText(filters.q) : null;
  let out: AdminCatalogProduct[] = rows.map((p) => {
    const ui = toUiProduct(p);
    const top = topSlugOf(p);
    ui.category = categoryFromTop(top);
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
          ? [
              {
                id: p.category.parent.id,
                slug: p.category.parent.slug,
                name: p.category.parent.name,
              },
            ]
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
      createdAt: iso(p.createdAt),
    } satisfies AdminCatalogProduct;
  });

  // Filtros en memoria — idénticos a la versión Prisma.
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
