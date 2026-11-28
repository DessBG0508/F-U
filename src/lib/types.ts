export type SizeOption = {
  ml: number;
  label?: string;
  price: number;
  /** Imagen ilustrativa del tamaño de botella (opcional) */
  image?: string;
  /** Stock del punto de entrega para esta variante (catálogo normalizado) */
  stock?: number;
  /** Id de la variante en product_variants */
  variantId?: string;
};

export type ProductCategory = "MUJER" | "HOMBRE" | "UNISEX" | "KIT";

export type Product = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  category: ProductCategory;
  family: string;
  type: string;
  description: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  duration: string;
  projection: string;
  sizes: SizeOption[];
  price: number;
  comparePrice: number | null;
  isNew: boolean;
  featured: boolean;
  active: boolean;
  rating: number;
  reviews: number;
  image: string;
};

export const discountPct = (p: Product): number =>
  p.comparePrice && p.comparePrice > p.price
    ? Math.round((1 - p.price / p.comparePrice) * 100)
    : 0;

export const isOffer = (p: Product): boolean =>
  p.comparePrice !== null && p.comparePrice > p.price;

/** Moneda única del sitio: pesos mexicanos (MXN). */
export const CURRENCY = "MXN";

export const formatMXN = (n: number): string =>
  `$${n.toLocaleString("es-MX")} MXN`;

export type CategoryFilter = "ALL" | ProductCategory;

export const FAMILY_LABEL: Record<string, string> = {
  CITRICO: "Cítrico",
  FLORAL: "Floral",
  ORIENTAL: "Oriental",
  AMADERADO: "Amaderado",
  ACUATICO: "Acuático",
  GOURMAND: "Gourmand",
  CUERO: "Cuero",
  MINERAL: "Mineral",
  KIT: "Colección",
};

export const TYPE_LABEL: Record<string, string> = {
  PERFUME: "Eau de Parfum",
  ELIXIR: "Elixir",
  MIST: "Body Mist",
  KIT: "Set",
};

export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  MUJER: "Mujer",
  HOMBRE: "Hombre",
  UNISEX: "Unisex",
  KIT: "Kits",
};

export const CATEGORY_DOT: Record<ProductCategory, string> = {
  MUJER: "#b89968",
  HOMBRE: "#8b8b8b",
  UNISEX: "#2563eb",
  KIT: "#e8c5c0",
};

export const FAMILY_OPTIONS = [
  "CITRICO",
  "FLORAL",
  "ORIENTAL",
  "AMADERADO",
  "ACUATICO",
  "GOURMAND",
  "CUERO",
  "MINERAL",
] as const;

export const TYPE_OPTIONS = ["PERFUME", "ELIXIR", "MIST"] as const;

/* =====================================================================
 * CATÁLOGO NORMALIZADO — tipos compartidos servidor/cliente.
 * (La capa de datos vive en src/lib/catalog.ts, solo servidor.)
 * ===================================================================== */

export type CatalogVariant = {
  id: string;
  sizeMl: number;
  price: number;
  oldPrice: number | null;
  stock: number;
  sku: string;
  barcode: string | null;
  isDefault: boolean;
};

export type CatalogImage = {
  id: string;
  url: string;
  alt: string;
  sortOrder: number;
  isPrimary: boolean;
};

export type CatalogNotes = {
  salida: string[];
  corazon: string[];
  fondo: string[];
};

export type CatalogReview = {
  id: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  isVerified: boolean;
  helpfulCount: number;
  createdAt: string;
};

export type CatalogCollectionRef = {
  id: string;
  slug: string;
  name: string;
};

export type Breadcrumb = { name: string; href: string | null };

/** Ficha completa para /producto/[slug]. */
export type CatalogProductDetail = {
  id: string;
  sku: string;
  slug: string;
  name: string;
  subtitle: string;
  brand: string;
  description: string;
  family: string;
  format: string;
  duration: string;
  projection: string;
  isActive: boolean;
  isFeatured: boolean;
  isNew: boolean;
  variants: CatalogVariant[];
  images: CatalogImage[];
  notes: CatalogNotes;
  rating: number;
  reviewCount: number;
  reviews: CatalogReview[];
  collections: CatalogCollectionRef[];
  breadcrumbs: Breadcrumb[];
  related: Product[];
};

/** Resumen para tarjetas de búsqueda y recomendaciones. */
export type CatalogSearchHit = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  family: string;
  format: string;
  image: string;
  fromPrice: number;
  variants: { ml: number; price: number; stock: number }[];
  matchedIn: string[];
};

export const NOTE_TYPE_LABEL: Record<string, string> = {
  salida: "Notas de salida",
  corazon: "Notas de corazón",
  fondo: "Notas de fondo",
};

/** Ingrediente normalizado (sin acentos, minúsculas) para búsquedas. */
export const normalizeText = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/** Vocabulario para autocompletado de notas olfativas en el admin. */
export const INGREDIENT_SUGGESTIONS = [
  "Bergamota", "Mandarina", "Limón", "Naranja", "Pomelo", "Cardamomo", "Pimienta rosa",
  "Azahar", "Jasmín", "Iris", "Rosa turca", "Peonía", "Ylang-ylang", "Flor de tilo",
  "Orquídea", "Neroli", "Lavanda", "Geranio", "Violeta", "Nardo",
  "Oud", "Pachulí", "Sándalo", "Cedro", "Vetiver", "Ámbar", "Vainilla bourbon",
  "Tonka", "Almizcle", "Almizcle blanco", "Ámbar gris", "Cuero suave", "Incienso",
  "Miel dorada", "Cacao", "Café", "Higo", "Coco", "Sal marina", "Bambú", "Musgo blanco",
] as const;
