import type { SizeOption } from "@/lib/types";
import { randomBytes } from "crypto";
import { cache as reactCache } from "react";
import { isPostgresEnabled, pgQuery, pgQueryRead } from "@/lib/pg";
import { isSupabaseEnabled, supabaseAdmin } from "@/lib/supabase";
import { invalidateUser } from "@/lib/session-cache";
import { CACHE_TTL, cacheInvalidateNamespace, getOrSet } from "@/lib/cache";
import { applySettingsPatch, rawToSettings, settingsToRaw, type SiteSettings } from "@/lib/settings";
import { getRawSettings, setSettingsRaw } from "@/lib/settings-store";
import { encryptPII, decryptPII } from "@/lib/pii-crypto";

/**
 * Capa de datos unificada para F&U Perfumes.
 *
 * Tres backends intercambiables con la MISMA interfaz (por prioridad):
 *  1. "postgres" — PostgreSQL de Supabase vía conexión directa SQL
 *     (activo cuando SUPABASE_DB_URL está definido en .env). ← MODO ACTUAL
 *  2. "supabase" — REST API de Supabase con service_role
 *     (cuando SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY están definidos).
 *  3. "local"    — Prisma + SQLite (fallback de desarrollo).
 *
 * Todas las funciones devuelven JSON puro (fechas ISO, sizes/items ya
 * parseados) para que las rutas API y páginas servidoras no distingan.
 */

export type DataBackend = "postgres" | "supabase" | "local";

/* =====================================================================
 * INVALIDACIÓN DE CACHÉS (escalabilidad — cache.ts)
 * Catálogo y settings viven en caché de 5 min / 1 h: cualquier mutación
 * administrativa llama a invalidateCatalogCache() / invalidateSettingsCache()
 * para que el storefront vea los cambios al instante (sin deploy).
 * ===================================================================== */

/** Invalida catálogo + índice de búsqueda + tags de unstable_cache. */
export async function invalidateCatalogCache(): Promise<void> {
  await Promise.all([
    cacheInvalidateNamespace("products"),
    cacheInvalidateNamespace("search"),
  ]);
  try {
    const { revalidateTag } = await import("next/cache");
    revalidateTag("fu-products", "max");
  } catch {
    // fuera de un request context (scripts): los tags expiran por revalidate
  }
}

export const DATA_BACKEND: DataBackend = isPostgresEnabled()
  ? "postgres"
  : isSupabaseEnabled()
    ? "supabase"
    : "local";

/* ---------- Tipos de fila (JSON-safe) ---------- */

export type RowUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  passwordHash: string;
  totpSecret: string | null;
  totpEnabled: boolean;
  blockedAt: string | null;
  blockedReason: string | null;
  cancelledAt: string | null;
  anonymizedAt: string | null;
  createdAt: string;
};

export type RowAuditLog = {
  id: string;
  userId: string | null;
  userEmail: string | null;
  action: string;
  resource: string | null;
  details: unknown;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

export type RowProduct = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  category: string;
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
  createdAt: string;
};

export type RowOrderItem = {
  name: string;
  sizeLabel: string;
  price: number;
  qty: number;
};

export type RowOrder = {
  id: string;
  reference: string;
  customer: string;
  phone: string;
  email: string | null;
  items: RowOrderItem[];
  total: number;
  status: string;
  paymentMethod: string;
  paymentConfirmed: boolean;
  userId: string | null;
  createdAt: string;
};

export type RowSubscriber = {
  id: string;
  name: string;
  email: string;
  source: string;
  status: string; // PENDING | CONFIRMED | RE_PERMISSION
  confirmedAt: string | null;
  createdAt: string;
};

export type NewUserInput = {
  name: string;
  email: string;
  phone: string | null;
  passwordHash: string;
  role?: string;
};

export type NewOrderInput = {
  reference: string;
  customer: string;
  phone: string;
  email: string | null;
  items: RowOrderItem[];
  total: number;
  status?: string;
  paymentMethod?: string;
  userId: string | null;
};

/** Datos que el admin puede crear/actualizar de un producto. */
export type ProductInput = {
  slug: string;
  name: string;
  subtitle: string;
  category: string;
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

export type OrderPatch = {
  status?: string;
  paymentConfirmed?: boolean;
};

/* ---------- Sistema de pagos híbrido ---------- */

export type RowPaymentMethod = {
  id: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  clabe: string;
  swift: string;
  instructions: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type PaymentMethodInput = {
  bankName: string;
  accountHolder: string;
  accountNumber?: string;
  clabe?: string;
  swift?: string;
  instructions?: string;
  isActive?: boolean;
  displayOrder?: number;
};

/**
 * Comprobante cifrado en reposo — AUDITORÍA B5 (AES-256-GCM).
 * Los data URLs legacy ("data:...") se re-cifran al primer update;
 * decryptPII los devuelve tal cual hasta que se migren.
 */
function encryptPaymentComprobante(value: string | null): string | null {
  if (!value) return null;
  return encryptPII(value);
}

function decryptPaymentComprobante(value: string | null): string | null {
  if (!value) return null;
  const plain = decryptPII(value);
  return plain || null;
}

/** Pago SIN el comprobante en claro (pesa hasta ~7 MB): sólo metadata. */
export type RowPayment = {
  id: string;
  orderId: string;
  methodId: string | null;
  amount: number;
  currency: string;
  reference: string;
  attempt: number;
  status: "pendiente" | "validado" | "rechazado";
  comprobanteName: string | null;
  comprobanteType: string | null;
  hasComprobante: boolean;
  expiresAt: string;
  validatedBy: string | null;
  validatedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  /* Contexto del pedido (join para el panel) */
  orderReference?: string;
  orderStatus?: string;
  customer?: string;
  email?: string | null;
  phone?: string;
  orderTotal?: number;
};

export type NewPaymentInput = {
  orderId: string;
  methodId?: string | null;
  amount: number;
  currency?: string;
  reference: string;
  attempt?: number;
  expiresAt: string; // ISO
};

export type PaymentPatch = {
  status?: "pendiente" | "validado" | "rechazado";
  comprobanteUrl?: string | null;
  comprobanteName?: string | null;
  comprobanteType?: string | null;
  validatedBy?: string | null;
  validatedAt?: string | null;
  rejectionReason?: string | null;
};

/* =====================================================================
 * BACKEND 1 · POSTGRES (Supabase vía conexión SQL directa)
 * ===================================================================== */

type PGProduct = {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  category: string;
  family: string;
  type: string;
  description: string;
  notes_top: string;
  notes_heart: string;
  notes_base: string;
  duration: string;
  projection: string;
  sizes: SizeOption[];
  price: number;
  compare_price: number | null;
  is_new: boolean;
  featured: boolean | null;
  active: boolean | null;
  rating: string | number;
  reviews: number;
  image: string;
  created_at: Date | string;
};

type PGUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  password_hash: string;
  totp_secret: string | null;
  totp_enabled: boolean | null;
  blocked_at: Date | string | null;
  blocked_reason: string | null;
  cancelled_at: Date | string | null;
  anonymized_at: Date | string | null;
  created_at: Date | string;
};

type PGAuditLog = {
  id: string;
  user_id: string | null;
  user_email: string | null;
  action: string;
  resource: string | null;
  details: unknown;
  ip: string | null;
  user_agent: string | null;
  created_at: Date | string;
};

type PGOrder = {
  id: string;
  reference: string;
  customer: string;
  phone: string;
  email: string | null;
  items: RowOrderItem[];
  total: number;
  status: string;
  payment_method: string | null;
  payment_confirmed: boolean | null;
  user_id: string | null;
  created_at: Date | string;
};

type PGSubscriber = {
  id: string;
  name: string;
  email: string;
  source: string;
  status: string | null;
  confirmed_at: Date | string | null;
  created_at: Date | string;
};

type PGPaymentMethod = {
  id: string;
  bank_name: string;
  account_holder: string;
  account_number: string | null;
  clabe: string | null;
  swift: string | null;
  instructions: string | null;
  is_active: boolean | null;
  display_order: number | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type PGPayment = {
  id: string;
  order_id: string;
  method_id: string | null;
  amount: number;
  currency: string | null;
  reference: string;
  attempt: number | null;
  status: string;
  comprobante_name: string | null;
  comprobante_type: string | null;
  /* comprobante_url existe pero NUNCA se selecciona en listas */
  expires_at: Date | string;
  validated_by: string | null;
  validated_at: Date | string | null;
  rejection_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  /* Columnas del JOIN con orders (opcionales) */
  order_reference?: string;
  order_status?: string;
  order_customer?: string;
  order_email?: string | null;
  order_phone?: string;
  order_total?: number;
};

const isoNullable = (v: Date | string | null): string | null =>
  v === null || v === undefined ? null : new Date(v).toISOString();

const iso = (v: Date | string) => new Date(v).toISOString();

function pgProduct(r: PGProduct): RowProduct {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    subtitle: r.subtitle,
    category: r.category,
    family: r.family,
    type: r.type,
    description: r.description,
    notesTop: r.notes_top,
    notesHeart: r.notes_heart,
    notesBase: r.notes_base,
    duration: r.duration,
    projection: r.projection,
    sizes: Array.isArray(r.sizes) ? r.sizes : JSON.parse(String(r.sizes)),
    price: Number(r.price),
    comparePrice: r.compare_price === null ? null : Number(r.compare_price),
    isNew: r.is_new,
    featured: r.featured ?? false,
    active: r.active ?? true,
    rating: Number(r.rating),
    reviews: Number(r.reviews),
    image: r.image,
    createdAt: iso(r.created_at),
  };
}

function pgUser(r: PGUser): RowUser {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    role: r.role,
    passwordHash: r.password_hash,
    totpSecret: r.totp_secret ?? null,
    totpEnabled: r.totp_enabled ?? false,
    blockedAt: isoNullable(r.blocked_at),
    blockedReason: r.blocked_reason ?? null,
    cancelledAt: isoNullable(r.cancelled_at),
    anonymizedAt: isoNullable(r.anonymized_at),
    createdAt: iso(r.created_at),
  };
}

function pgAuditLog(r: PGAuditLog): RowAuditLog {
  return {
    id: r.id,
    userId: r.user_id,
    userEmail: r.user_email,
    action: r.action,
    resource: r.resource,
    details: r.details,
    ip: r.ip,
    userAgent: r.user_agent,
    createdAt: iso(r.created_at),
  };
}

function pgPaymentMethod(r: PGPaymentMethod): RowPaymentMethod {
  return {
    id: r.id,
    bankName: r.bank_name,
    accountHolder: r.account_holder,
    accountNumber: r.account_number ?? "",
    clabe: r.clabe ?? "",
    swift: r.swift ?? "",
    instructions: r.instructions ?? "",
    isActive: r.is_active ?? true,
    displayOrder: r.display_order ?? 0,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

function pgPayment(r: PGPayment): RowPayment {
  return {
    id: r.id,
    orderId: r.order_id,
    methodId: r.method_id,
    amount: Number(r.amount),
    currency: r.currency ?? "MXN",
    reference: r.reference,
    attempt: r.attempt ?? 1,
    status: (r.status as RowPayment["status"]) ?? "pendiente",
    comprobanteName: r.comprobante_name,
    comprobanteType: r.comprobante_type,
    hasComprobante: r.comprobante_name !== null && r.comprobante_name !== undefined,
    expiresAt: iso(r.expires_at),
    validatedBy: r.validated_by,
    validatedAt: isoNullable(r.validated_at),
    rejectionReason: r.rejection_reason,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    orderReference: r.order_reference,
    orderStatus: r.order_status,
    customer: r.order_customer,
    email: r.order_email,
    phone: r.order_phone,
    orderTotal: r.order_total !== undefined ? Number(r.order_total) : undefined,
  };
}

function pgOrder(r: PGOrder): RowOrder {
  return {
    id: r.id,
    reference: r.reference,
    customer: r.customer,
    phone: r.phone,
    email: r.email,
    items: Array.isArray(r.items) ? r.items : JSON.parse(String(r.items)),
    total: Number(r.total),
    status: r.status,
    paymentMethod: r.payment_method ?? "POR_CONFIRMAR",
    paymentConfirmed: r.payment_confirmed ?? false,
    userId: r.user_id,
    createdAt: iso(r.created_at),
  };
}

/* =====================================================================
 * BACKEND 2 · SUPABASE REST (service role)
 * ===================================================================== */

type SBProduct = Omit<
  PGProduct,
  "created_at" | "rating"
> & {
  created_at: string;
  rating: number;
};

type SBUser = Omit<
  PGUser,
  | "created_at"
  | "totp_enabled"
  | "blocked_at"
  | "blocked_reason"
  | "cancelled_at"
  | "anonymized_at"
> & {
  created_at: string;
  totp_enabled: boolean | null;
  blocked_at: string | null;
  blocked_reason: string | null;
  cancelled_at: string | null;
  anonymized_at: string | null;
};

type SBOrder = Omit<PGOrder, "created_at"> & { created_at: string };

type SBSubscriber = Omit<PGSubscriber, "created_at"> & { created_at: string };

function sbProduct(r: SBProduct): RowProduct {
  return {
    ...pgProduct(r as unknown as PGProduct),
    createdAt: r.created_at,
  };
}

function sbUser(r: SBUser): RowUser {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    role: r.role,
    passwordHash: r.password_hash,
    totpSecret: r.totp_secret ?? null,
    totpEnabled: r.totp_enabled ?? false,
    blockedAt: r.blocked_at ?? null,
    blockedReason: r.blocked_reason ?? null,
    cancelledAt: r.cancelled_at ?? null,
    anonymizedAt: r.anonymized_at ?? null,
    createdAt: r.created_at,
  };
}

function sbOrder(r: SBOrder): RowOrder {
  return {
    id: r.id,
    reference: r.reference,
    customer: r.customer,
    phone: r.phone,
    email: r.email,
    items: Array.isArray(r.items) ? r.items : JSON.parse(String(r.items)),
    total: Number(r.total),
    status: r.status,
    paymentMethod: r.payment_method ?? "POR_CONFIRMAR",
    paymentConfirmed: r.payment_confirmed ?? false,
    userId: r.user_id,
    createdAt: r.created_at,
  };
}

const sb = () => {
  const client = supabaseAdmin();
  if (!client) throw new Error("Supabase no está configurado en .env");
  return client;
};

/* =====================================================================
 * PRODUCTOS
 * ===================================================================== */

/** AUDITORÍA B16 — techo duro de filas por consulta de lista (DoS/respuesta gigante). */
export const LIST_ROW_CAP = 500;

export async function listProducts(
  includeInactive = false
): Promise<RowProduct[]> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQueryRead<PGProduct>(
      includeInactive
        ? `select * from products order by created_at asc limit ${LIST_ROW_CAP}`
        : `select * from products where coalesce(active, true) order by created_at asc limit ${LIST_ROW_CAP}`
    );
    return rows.map(pgProduct);
  }

  if (DATA_BACKEND === "supabase") {
    let q = sb().from("products").select("*").order("created_at", {
      ascending: true,
    }).limit(LIST_ROW_CAP);
    if (!includeInactive) q = q.eq("active", true);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data as SBProduct[]).map(sbProduct);
  }

  const { db } = await import("@/lib/db");
  const rows = await db.product.findMany({
    where: includeInactive ? undefined : { active: true },
    orderBy: { createdAt: "asc" },
    take: LIST_ROW_CAP,
  });
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    subtitle: r.subtitle,
    category: r.category,
    family: r.family,
    type: r.type,
    description: r.description,
    notesTop: r.notesTop,
    notesHeart: r.notesHeart,
    notesBase: r.notesBase,
    duration: r.duration,
    projection: r.projection,
    sizes: JSON.parse(r.sizes) as SizeOption[],
    price: r.price,
    comparePrice: r.comparePrice ?? null,
    isNew: r.isNew,
    featured: r.featured,
    active: r.active,
    rating: r.rating,
    reviews: r.reviews,
    image: r.image,
    createdAt: r.createdAt.toISOString(),
  }));
}

/* =====================================================================
 * CONFIGURACIÓN DEL SITIO (site_settings key-value)
 * El store con caché en memoria vive en settings-store.ts; aquí solo
 * se compone la vista tipada y se guardan claves vía applySettingsPatch.
 * ===================================================================== */

/* RENDIMIENTO — getSettings se llama 3+ veces por render (generateMetadata,
 * RootLayout y la página). reactCache() deduplica por request; el TTL de
 * 1 h de getRawSettings (settings-store) cubre entre requests; la capa
 * getOrSet además deduplica in-flight entre requests concurrentes. */
const getSettingsCached = reactCache(async (): Promise<SiteSettings> => {
  const raw = await getRawSettings();
  return rawToSettings(raw);
});

export async function getSettings(): Promise<SiteSettings> {
  return getSettingsCached();
}

/**
 * Guarda un patch por secciones (formato histórico del panel):
 * convierte la vista a claves KV, las escribe con `updated_by` y
 * devuelve la configuración resultante.
 */
export async function saveSettings(
  patch: unknown,
  updatedBy: string | null = null
): Promise<SiteSettings> {
  const current = await getSettings();
  const { raw, settings } = applySettingsPatch(
    current,
    (patch ?? {}) as Record<string, unknown>
  );
  // Solo se escriben las claves que realmente cambiaron: así updated_at
  // y updated_by reflejan ediciones reales y la auditoría queda fina.
  const beforeRaw = settingsToRaw(current);
  const changed: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (JSON.stringify(v) !== JSON.stringify(beforeRaw[k])) changed[k] = v;
  }
  /* AUDITORÍA B14 — saneado server-side (choke point único): todo valor
   * rich_text que llega del panel pasa por DOMPurify antes de tocar la
   * DB, aunque el cliente omita el saneado del editor. */
  const { SETTING_DEFS_BY_KEY } = await import("@/lib/settings");
  for (const [k, v] of Object.entries(changed)) {
    if (SETTING_DEFS_BY_KEY[k]?.type === "rich_text" && typeof v === "string") {
      const { sanitizeRichText } = await import("@/lib/sanitize");
      changed[k] = sanitizeRichText(v);
    }
  }
  if (Object.keys(changed).length > 0) {
    await setSettingsRaw(changed, updatedBy);
  }
  return settings;
}

/* =====================================================================
 * BANNERS programados (CMS)
 * position: hero | medium | side — la activación por fecha se evalúa
 * AL LEER (isActive && start ≤ ahora ≤ fin), sin necesidad de cron.
 * ===================================================================== */

export type RowBanner = {
  id: string;
  position: string;
  imageUrl: string;
  linkUrl: string;
  alt: string;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

type PGBanner = {
  id: string;
  position: string;
  image_url: string;
  link_url: string;
  alt: string;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

type PrismaBannerRow = {
  id: string;
  position: string;
  imageUrl: string;
  linkUrl: string;
  alt: string;
  startDate: Date | null;
  endDate: Date | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

function mapBanner(r: PrismaBannerRow): RowBanner {
  return {
    id: r.id,
    position: r.position,
    imageUrl: r.imageUrl,
    linkUrl: r.linkUrl,
    alt: r.alt,
    startDate: r.startDate ? new Date(r.startDate).toISOString() : null,
    endDate: r.endDate ? new Date(r.endDate).toISOString() : null,
    isActive: r.isActive,
    sortOrder: r.sortOrder,
    createdAt: new Date(r.createdAt).toISOString(),
    updatedAt: new Date(r.updatedAt).toISOString(),
  };
}

function mapPgBanner(r: PGBanner): RowBanner {
  return mapBanner({
    id: r.id,
    position: r.position,
    imageUrl: r.image_url,
    linkUrl: r.link_url,
    alt: r.alt,
    startDate: r.start_date ? new Date(r.start_date) : null,
    endDate: r.end_date ? new Date(r.end_date) : null,
    isActive: r.is_active,
    sortOrder: r.sort_order,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  });
}

/* RENDIMIENTO — lectura pública de banners activos (RootLayout +
 * /api/settings la piden en CADA request). Caché 1 h en el namespace
 * "settings", invalidada al mutar banners desde /admin. Devuelve JSON
 * puro (fechas ISO) — el consumidor (BannerPublic) ya espera strings. */
export type ActiveBannerPublic = {
  id: string;
  position: string;
  imageUrl: string;
  linkUrl: string;
  alt: string;
  startDate: string | null;
  endDate: string | null;
  sortOrder: number;
};

export async function listActiveBanners(): Promise<ActiveBannerPublic[]> {
  return getOrSet<ActiveBannerPublic[]>(
    "settings",
    "banners:active",
    CACHE_TTL.settings,
    async () => {
      let rows: ActiveBannerPublic[] = [];
      if (DATA_BACKEND === "postgres") {
        const result = await pgQueryRead<PGBanner>(
          "select * from banners order by sort_order asc, created_at desc"
        );
        rows = result.map((r) => ({
          id: r.id,
          position: r.position,
          imageUrl: r.image_url,
          linkUrl: r.link_url,
          alt: r.alt,
          startDate: r.start_date,
          endDate: r.end_date,
          sortOrder: r.sort_order,
        }));
      } else if (DATA_BACKEND === "supabase") {
        const { data, error } = await sb()
          .from("banners")
          .select("*")
          .order("sort_order", { ascending: true });
        if (error) throw new Error(error.message);
        rows = ((data ?? []) as PGBanner[]).map((r) => ({
          id: r.id,
          position: r.position,
          imageUrl: r.image_url,
          linkUrl: r.link_url,
          alt: r.alt,
          startDate: r.start_date,
          endDate: r.end_date,
          sortOrder: r.sort_order,
        }));
      } else {
        const { db } = await import("@/lib/db");
        const result = await db.banner.findMany({
          orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        });
        rows = result.map((b) => ({
          id: b.id,
          position: b.position,
          imageUrl: b.imageUrl,
          linkUrl: b.linkUrl,
          alt: b.alt,
          startDate: b.startDate ? b.startDate.toISOString() : null,
          endDate: b.endDate ? b.endDate.toISOString() : null,
          sortOrder: b.sortOrder,
        }));
      }
      const now = new Date();
      return rows.filter((b) =>
        bannerIsActive({
          isActive: true,
          startDate: b.startDate,
          endDate: b.endDate,
        }, now)
      );
    }
  );
}

/** ¿Está activo y dentro de su ventana de publicación? */
export function bannerIsActive(
  b: Pick<RowBanner, "isActive" | "startDate" | "endDate">,
  now: Date = new Date()
): boolean {
  if (!b.isActive) return false;
  if (b.startDate && new Date(b.startDate) > now) return false;
  if (b.endDate && new Date(b.endDate) < now) return false;
  return true;
}

export async function listBanners(
  opts: { onlyActive?: boolean; position?: string } = {}
): Promise<RowBanner[]> {
  let rows: RowBanner[];

  if (DATA_BACKEND === "postgres") {
    // storefront read → read replica cuando SUPABASE_DB_REPLICA_URL esté definida
    const result = await pgQueryRead<PGBanner>(
      "select * from banners order by sort_order asc, created_at desc"
    );
    rows = result.map(mapPgBanner);
  } else if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("banners")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) throw new Error(error.message);
    rows = ((data ?? []) as PGBanner[]).map(mapPgBanner);
  } else {
    const { db } = await import("@/lib/db");
    const result = await db.banner.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    });
    rows = result.map(mapBanner);
  }

  let filtered = rows;
  if (opts.position) {
    filtered = filtered.filter((b) => b.position === opts.position);
  }
  if (opts.onlyActive) {
    filtered = filtered.filter((b) => bannerIsActive(b));
  }
  return filtered;
}

export type BannerInput = {
  position?: string;
  imageUrl?: string;
  linkUrl?: string;
  alt?: string;
  startDate?: string | null;
  endDate?: string | null;
  isActive?: boolean;
  sortOrder?: number;
};

function normalizeBannerInput(input: BannerInput): Required<Omit<BannerInput, "startDate" | "endDate">> & {
  startDate: Date | null;
  endDate: Date | null;
} {
  const position = ["hero", "medium", "side"].includes(input.position ?? "")
    ? (input.position as string)
    : "medium";
  return {
    position,
    imageUrl: (input.imageUrl ?? "").trim(),
    linkUrl: (input.linkUrl ?? "").trim(),
    alt: (input.alt ?? "").trim(),
    startDate: input.startDate ? new Date(input.startDate) : null,
    endDate: input.endDate ? new Date(input.endDate) : null,
    isActive: input.isActive !== false,
    sortOrder: Number.isFinite(input.sortOrder) ? Number(input.sortOrder) : 0,
  };
}

export async function createBanner(input: BannerInput): Promise<RowBanner> {
  const v = normalizeBannerInput(input);

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGBanner>(
      `insert into banners (position, image_url, link_url, alt, start_date, end_date, is_active, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
      [v.position, v.imageUrl, v.linkUrl, v.alt, v.startDate?.toISOString() ?? null, v.endDate?.toISOString() ?? null, v.isActive, v.sortOrder]
    );
    return mapPgBanner(rows[0]);
  }
  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("banners")
      .insert({
        position: v.position,
        image_url: v.imageUrl,
        link_url: v.linkUrl,
        alt: v.alt,
        start_date: v.startDate?.toISOString() ?? null,
        end_date: v.endDate?.toISOString() ?? null,
        is_active: v.isActive,
        sort_order: v.sortOrder,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    void cacheInvalidateNamespace("settings"); /* banners:active */
    return mapPgBanner(data as PGBanner);
  }

  const { db } = await import("@/lib/db");
  const row = await db.banner.create({ data: v });
  void cacheInvalidateNamespace("settings"); /* banners:active */
  return mapBanner(row);
}

export async function updateBanner(
  id: string,
  patch: BannerInput
): Promise<RowBanner | null> {
  const existing = (await listBanners()).find((b) => b.id === id);
  if (!existing) return null;
  const v = normalizeBannerInput({
    position: patch.position ?? existing.position,
    imageUrl: patch.imageUrl ?? existing.imageUrl,
    linkUrl: patch.linkUrl ?? existing.linkUrl,
    alt: patch.alt ?? existing.alt,
    startDate: patch.startDate !== undefined ? patch.startDate : existing.startDate,
    endDate: patch.endDate !== undefined ? patch.endDate : existing.endDate,
    isActive: patch.isActive !== undefined ? patch.isActive : existing.isActive,
    sortOrder: patch.sortOrder ?? existing.sortOrder,
  });

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGBanner>(
      `update banners set position=$2, image_url=$3, link_url=$4, alt=$5,
         start_date=$6, end_date=$7, is_active=$8, sort_order=$9, updated_at=now()
       where id=$1 returning *`,
      [id, v.position, v.imageUrl, v.linkUrl, v.alt, v.startDate?.toISOString() ?? null, v.endDate?.toISOString() ?? null, v.isActive, v.sortOrder]
    );
    void cacheInvalidateNamespace("settings"); /* banners:active */
    return rows[0] ? mapPgBanner(rows[0]) : null;
  }
  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("banners")
      .update({
        position: v.position,
        image_url: v.imageUrl,
        link_url: v.linkUrl,
        alt: v.alt,
        start_date: v.startDate?.toISOString() ?? null,
        end_date: v.endDate?.toISOString() ?? null,
        is_active: v.isActive,
        sort_order: v.sortOrder,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    void cacheInvalidateNamespace("settings"); /* banners:active */
    return data ? mapPgBanner(data as PGBanner) : null;
  }

  const { db } = await import("@/lib/db");
  const row = await db.banner.update({ where: { id }, data: v });
  void cacheInvalidateNamespace("settings"); /* banners:active */
  return mapBanner(row);
}

export async function deleteBanner(id: string): Promise<boolean> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ id: string }>(
      "delete from banners where id = $1 returning id",
      [id]
    );
    void cacheInvalidateNamespace("settings"); /* banners:active */
    return rows.length > 0;
  }
  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb().from("banners").delete().eq("id", id).select("id");
    if (error) throw new Error(error.message);
    void cacheInvalidateNamespace("settings"); /* banners:active */
    return (data ?? []).length > 0;
  }
  const { db } = await import("@/lib/db");
  const row = await db.banner.delete({ where: { id } }).catch(() => null);
  void cacheInvalidateNamespace("settings"); /* banners:active */
  return row !== null;
}

/* =====================================================================
 * CRUD DE PRODUCTOS (panel de administración)
 * ===================================================================== */

export async function findProductById(
  id: string
): Promise<RowProduct | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGProduct>(
      "select * from products where id = $1 limit 1",
      [id]
    );
    return rows[0] ? pgProduct(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("products")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbProduct(data as SBProduct) : null;
  }

  const { db } = await import("@/lib/db");
  const r = await db.product.findUnique({ where: { id } });
  return r
    ? {
        id: r.id,
        slug: r.slug,
        name: r.name,
        subtitle: r.subtitle,
        category: r.category,
        family: r.family,
        type: r.type,
        description: r.description,
        notesTop: r.notesTop,
        notesHeart: r.notesHeart,
        notesBase: r.notesBase,
        duration: r.duration,
        projection: r.projection,
        sizes: JSON.parse(r.sizes) as SizeOption[],
        price: r.price,
        comparePrice: r.comparePrice ?? null,
        isNew: r.isNew,
        featured: r.featured,
        active: r.active,
        rating: r.rating,
        reviews: r.reviews,
        image: r.image,
        createdAt: r.createdAt.toISOString(),
      }
    : null;
}

export async function createProduct(input: ProductInput): Promise<RowProduct> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGProduct>(
      `insert into products
        (slug, name, subtitle, category, family, type, description,
         notes_top, notes_heart, notes_base, duration, projection,
         sizes, price, compare_price, is_new, featured, active, rating, reviews, image)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18,$19,$20,$21)
       returning *`,
      [
        input.slug,
        input.name,
        input.subtitle,
        input.category,
        input.family,
        input.type,
        input.description,
        input.notesTop,
        input.notesHeart,
        input.notesBase,
        input.duration,
        input.projection,
        JSON.stringify(input.sizes),
        input.price,
        input.comparePrice,
        input.isNew,
        input.featured,
        input.active,
        input.rating,
        input.reviews,
        input.image,
      ]
    );
    return pgProduct(rows[0]);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("products")
      .insert({
        slug: input.slug,
        name: input.name,
        subtitle: input.subtitle,
        category: input.category,
        family: input.family,
        type: input.type,
        description: input.description,
        notes_top: input.notesTop,
        notes_heart: input.notesHeart,
        notes_base: input.notesBase,
        duration: input.duration,
        projection: input.projection,
        sizes: input.sizes,
        price: input.price,
        compare_price: input.comparePrice,
        is_new: input.isNew,
        featured: input.featured,
        active: input.active,
        rating: input.rating,
        reviews: input.reviews,
        image: input.image,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return sbProduct(data as SBProduct);
  }

  const { db } = await import("@/lib/db");
  const r = await db.product.create({
    data: {
      slug: input.slug,
      name: input.name,
      subtitle: input.subtitle,
      category: input.category,
      family: input.family,
      type: input.type,
      description: input.description,
      notesTop: input.notesTop,
      notesHeart: input.notesHeart,
      notesBase: input.notesBase,
      duration: input.duration,
      projection: input.projection,
      sizes: JSON.stringify(input.sizes),
      price: input.price,
      comparePrice: input.comparePrice,
      isNew: input.isNew,
      featured: input.featured,
      active: input.active,
      rating: input.rating,
      reviews: input.reviews,
      image: input.image,
    },
  });
  return {
    ...r,
    sizes: JSON.parse(r.sizes) as SizeOption[],
    createdAt: r.createdAt.toISOString(),
  };
}

export async function updateProduct(
  id: string,
  patch: Partial<ProductInput>
): Promise<RowProduct | null> {
  const COLUMN_MAP: Record<string, string> = {
    slug: "slug",
    name: "name",
    subtitle: "subtitle",
    category: "category",
    family: "family",
    type: "type",
    description: "description",
    notesTop: "notes_top",
    notesHeart: "notes_heart",
    notesBase: "notes_base",
    duration: "duration",
    projection: "projection",
    sizes: "sizes",
    price: "price",
    comparePrice: "compare_price",
    isNew: "is_new",
    featured: "featured",
    active: "active",
    rating: "rating",
    reviews: "reviews",
    image: "image",
  };

  const entries = Object.entries(patch).filter(
    ([k, v]) => COLUMN_MAP[k] !== undefined && v !== undefined
  );
  if (entries.length === 0) return await findProductById(id);

  if (DATA_BACKEND === "postgres") {
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const [key, value] of entries) {
      params.push(key === "sizes" ? JSON.stringify(value) : value);
      const col = COLUMN_MAP[key];
      const cast = key === "sizes" ? "::jsonb" : "";
      sets.push(`${col} = $${params.length}${cast}`);
    }
    const rows = await pgQuery<PGProduct>(
      `update products set ${sets.join(", ")} where id = $1 returning *`,
      params
    );
    return rows[0] ? pgProduct(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const update: Record<string, unknown> = {};
    for (const [key, value] of entries) update[COLUMN_MAP[key]] = value;
    const { data, error } = await sb()
      .from("products")
      .update(update)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbProduct(data as SBProduct) : null;
  }

  const { db } = await import("@/lib/db");
  const data: Record<string, unknown> = {};
  for (const [key, value] of entries) {
    data[key] = key === "sizes" ? JSON.stringify(value) : value;
  }
  const r = await db.product.update({ where: { id }, data });
  return {
    ...r,
    sizes: JSON.parse(r.sizes) as SizeOption[],
    createdAt: r.createdAt.toISOString(),
  };
}

export async function deleteProduct(id: string): Promise<boolean> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ id: string }>(
      "delete from products where id = $1 returning id",
      [id]
    );
    return rows.length > 0;
  }

  if (DATA_BACKEND === "supabase") {
    const { error, count } = await sb()
      .from("products")
      .delete()
      .eq("id", id);
    if (error) throw new Error(error.message);
    return (count ?? 0) > 0;
  }

  const { db } = await import("@/lib/db");
  const existing = await db.product.findUnique({ where: { id } });
  if (!existing) return false;
  await db.product.delete({ where: { id } });
  return true;
}

/* =====================================================================
 * USUARIOS
 * ===================================================================== */

export async function findUserByEmail(email: string): Promise<RowUser | null> {
  const normalized = email.trim().toLowerCase();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGUser>(
      "select * from users where email = $1 limit 1",
      [normalized]
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .select("*")
      .eq("email", normalized)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }

  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({ where: { email: normalized } });
  return user ? rowFromPrismaUser(user) : null;
}

export async function findUserById(id: string): Promise<RowUser | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGUser>(
      "select * from users where id = $1 limit 1",
      [id]
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }

  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({ where: { id } });
  return user ? rowFromPrismaUser(user) : null;
}

/** Convierte una fila Prisma (fechas Date) en RowUser JSON-safe. */
function rowFromPrismaUser(user: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  passwordHash: string;
  totpSecret: string | null;
  totpEnabled: boolean;
  blockedAt: Date | null;
  blockedReason: string | null;
  cancelledAt: Date | null;
  anonymizedAt: Date | null;
  createdAt: Date;
}): RowUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    passwordHash: user.passwordHash,
    totpSecret: user.totpSecret,
    totpEnabled: user.totpEnabled,
    blockedAt: user.blockedAt?.toISOString() ?? null,
    blockedReason: user.blockedReason,
    cancelledAt: user.cancelledAt?.toISOString() ?? null,
    anonymizedAt: user.anonymizedAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function createUser(input: NewUserInput): Promise<RowUser> {
  const email = input.email.trim().toLowerCase();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGUser>(
      `insert into users (name, email, phone, password_hash, role)
       values ($1, $2, $3, $4, $5) returning *`,
      [input.name.trim(), email, input.phone, input.passwordHash, input.role ?? "CLIENTE"]
    );
    return pgUser(rows[0]);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .insert({
        name: input.name.trim(),
        email,
        phone: input.phone,
        password_hash: input.passwordHash,
        role: input.role ?? "CLIENTE",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return sbUser(data as SBUser);
  }

  const { db } = await import("@/lib/db");
  const user = await db.user.create({
    data: {
      name: input.name.trim(),
      email,
      phone: input.phone,
      passwordHash: input.passwordHash,
      role: input.role ?? "CLIENTE",
    },
  });
  return rowFromPrismaUser(user);
}

export async function listUsers(limit = 200): Promise<RowUser[]> {
  const take = clampListLimit(limit);
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGUser>(
      "select id, name, email, phone, role, blocked_at, blocked_reason, cancelled_at, anonymized_at, created_at from users order by created_at desc limit $1",
      [take]
    );
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      passwordHash: "",
      totpSecret: null,
      totpEnabled: false,
      blockedAt: isoNullable(u.blocked_at),
      blockedReason: u.blocked_reason ?? null,
      cancelledAt: isoNullable(u.cancelled_at),
      anonymizedAt: isoNullable(u.anonymized_at),
      createdAt: iso(u.created_at),
    }));
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .select(
        "id, name, email, phone, role, blocked_at, blocked_reason, cancelled_at, anonymized_at, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(take);
    if (error) throw new Error(error.message);
    return (data as SBUser[]).map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      passwordHash: "",
      totpSecret: null,
      totpEnabled: false,
      blockedAt: u.blocked_at ?? null,
      blockedReason: u.blocked_reason ?? null,
      cancelledAt: u.cancelled_at ?? null,
      anonymizedAt: u.anonymized_at ?? null,
      createdAt: u.created_at,
    }));
  }

  const { db } = await import("@/lib/db");
  const rows = await db.user.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      blockedAt: true,
      blockedReason: true,
      cancelledAt: true,
      anonymizedAt: true,
      createdAt: true,
    },
  });
  return rows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    passwordHash: "",
    totpSecret: null,
    totpEnabled: false,
    blockedAt: u.blockedAt?.toISOString() ?? null,
    blockedReason: u.blockedReason,
    cancelledAt: u.cancelledAt?.toISOString() ?? null,
    anonymizedAt: u.anonymizedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  }));
}

/* =====================================================================
 * PEDIDOS
 * ===================================================================== */

export async function createOrder(input: NewOrderInput): Promise<RowOrder> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGOrder>(
      `insert into orders (reference, customer, phone, email, items, total, status, payment_method, user_id)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9) returning *`,
      [
        input.reference,
        input.customer,
        input.phone,
        input.email,
        JSON.stringify(input.items),
        input.total,
        input.status ?? "POR_ENCARGO",
        input.paymentMethod ?? "POR_CONFIRMAR",
        input.userId,
      ]
    );
    return pgOrder(rows[0]);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("orders")
      .insert({
        reference: input.reference,
        customer: input.customer,
        phone: input.phone,
        email: input.email,
        items: input.items,
        total: input.total,
        status: input.status ?? "POR_ENCARGO",
        payment_method: input.paymentMethod ?? "POR_CONFIRMAR",
        user_id: input.userId,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return sbOrder(data as SBOrder);
  }

  const { db } = await import("@/lib/db");
  const order = await db.order.create({
    data: {
      reference: input.reference,
      customer: input.customer,
      phone: input.phone,
      email: input.email,
      items: JSON.stringify(input.items),
      total: input.total,
      status: input.status ?? "POR_ENCARGO",
      paymentMethod: input.paymentMethod ?? "POR_CONFIRMAR",
      userId: input.userId,
    },
  });
  return {
    ...order,
    items: input.items,
    createdAt: order.createdAt.toISOString(),
  };
}

export async function findOrderByReference(
  reference: string
): Promise<RowOrder | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGOrder>(
      "select * from orders where reference = $1 limit 1",
      [reference]
    );
    return rows[0] ? pgOrder(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("orders")
      .select("*")
      .eq("reference", reference)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbOrder(data as SBOrder) : null;
  }

  const { db } = await import("@/lib/db");
  const order = await db.order.findUnique({ where: { reference } });
  return order
    ? {
        ...order,
        items: JSON.parse(order.items) as RowOrderItem[],
        createdAt: order.createdAt.toISOString(),
      }
    : null;
}

export async function findOrderById(id: string): Promise<RowOrder | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGOrder>(
      "select * from orders where id = $1 limit 1",
      [id]
    );
    return rows[0] ? pgOrder(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("orders")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbOrder(data as SBOrder) : null;
  }

  const { db } = await import("@/lib/db");
  const order = await db.order.findUnique({ where: { id } });
  return order
    ? {
        ...order,
        items: JSON.parse(order.items) as RowOrderItem[],
        createdAt: order.createdAt.toISOString(),
      }
    : null;
}

/** El pedido dueño de un pago (el cliente puede citar la referencia del pago). */
export async function findOrderByPaymentReference(
  paymentReference: string
): Promise<RowOrder | null> {
  const payment = await findPaymentByReference(paymentReference);
  if (!payment) return null;
  return findOrderById(payment.orderId);
}

export async function listOrdersByUser(userId: string): Promise<RowOrder[]> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGOrder>(
      "select * from orders where user_id = $1 order by created_at desc limit $2",
      [userId, LIST_ROW_CAP]
    );
    return rows.map(pgOrder);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("orders")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(LIST_ROW_CAP);
    if (error) throw new Error(error.message);
    return (data as SBOrder[]).map(sbOrder);
  }

  const { db } = await import("@/lib/db");
  const rows = await db.order.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: LIST_ROW_CAP,
  });
  return rows.map((o) => ({
    ...o,
    items: JSON.parse(o.items) as RowOrderItem[],
    createdAt: o.createdAt.toISOString(),
  }));
}

/**
 * AUDITORÍA B16 — listados con LIMIT obligatorio (default 200, máx 500).
 * Sin límite, el panel crecería linealmente con la tabla (DoS de
 * respuesta gigante). Las rutas pueden pasar ?limit=… (clamped).
 */
export function clampListLimit(limit?: number | string | null): number {
  const n = typeof limit === "string" ? Number.parseInt(limit, 10) : limit ?? 200;
  if (!Number.isFinite(n) || n <= 0) return 200;
  return Math.min(Math.trunc(n), 500);
}

export async function listAllOrders(limit = 200): Promise<RowOrder[]> {
  const take = clampListLimit(limit);
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGOrder>(
      "select * from orders order by created_at desc limit $1",
      [take]
    );
    return rows.map(pgOrder);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(take);
    if (error) throw new Error(error.message);
    return (data as SBOrder[]).map(sbOrder);
  }

  const { db } = await import("@/lib/db");
  const rows = await db.order.findMany({
    orderBy: { createdAt: "desc" },
    take,
  });
  return rows.map((o) => ({
    ...o,
    items: JSON.parse(o.items) as RowOrderItem[],
    createdAt: o.createdAt.toISOString(),
  }));
}

export async function updateOrder(
  reference: string,
  patch: OrderPatch
): Promise<RowOrder | null> {
  const wantsStatus = patch.status !== undefined;
  const wantsPayment = patch.paymentConfirmed !== undefined;
  if (!wantsStatus && !wantsPayment) return await findOrderByReference(reference);

  if (DATA_BACKEND === "postgres") {
    const sets: string[] = [];
    const params: unknown[] = [reference];
    if (wantsStatus) {
      params.push(patch.status);
      sets.push(`status = $${params.length}`);
    }
    if (wantsPayment) {
      params.push(patch.paymentConfirmed);
      sets.push(`payment_confirmed = $${params.length}`);
    }
    const rows = await pgQuery<PGOrder>(
      `update orders set ${sets.join(", ")} where reference = $1 returning *`,
      params
    );
    return rows[0] ? pgOrder(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const update: Record<string, unknown> = {};
    if (wantsStatus) update.status = patch.status;
    if (wantsPayment) update.payment_confirmed = patch.paymentConfirmed;
    const { data, error } = await sb()
      .from("orders")
      .update(update)
      .eq("reference", reference)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbOrder(data as SBOrder) : null;
  }

  const { db } = await import("@/lib/db");
  const order = await db.order.update({
    where: { reference },
    data: {
      ...(wantsStatus ? { status: patch.status } : {}),
      ...(wantsPayment ? { paymentConfirmed: patch.paymentConfirmed } : {}),
    },
  });
  return {
    ...order,
    items: JSON.parse(order.items) as RowOrderItem[],
    createdAt: order.createdAt.toISOString(),
  };
}

/** Compatibilidad: solo cambia el estado del pedido. */
export async function updateOrderStatus(
  reference: string,
  status: string
): Promise<RowOrder | null> {
  return updateOrder(reference, { status });
}

/* =====================================================================
 * SISTEMA DE PAGOS HÍBRIDO (payment_methods + payments)
 *  · El comprobante (data URL ≤5MB) NUNCA viaja en listas: se sirve
 *    bajo demanda con getPaymentComprobante().
 * ===================================================================== */

const PAYMENT_SELECT_COLS = `
  p.id, p.order_id, p.method_id, p.amount, p.currency, p.reference,
  p.attempt, p.status, p.comprobante_name, p.comprobante_type,
  p.expires_at, p.validated_by, p.validated_at, p.rejection_reason,
  p.created_at, p.updated_at`;

const PAYMENT_JOIN_COLS = `,
  o.reference as order_reference, o.status as order_status,
  o.customer as order_customer, o.email as order_email,
  o.phone as order_phone, o.total as order_total`;

export async function listPaymentMethods(
  includeInactive = false
): Promise<RowPaymentMethod[]> {
  if (DATA_BACKEND === "postgres") {
    /* Lectura pura → pool de lectura (antes iba al pool de escritura y
     * cada request en frío pagaba el RTT del pooler dos veces). */
    const rows = await pgQueryRead<PGPaymentMethod>(
      includeInactive
        ? "select * from payment_methods order by display_order asc, created_at asc"
        : "select * from payment_methods where coalesce(is_active, true) order by display_order asc, created_at asc"
    );
    return rows.map(pgPaymentMethod);
  }

  if (DATA_BACKEND === "supabase") {
    let q = sb()
      .from("payment_methods")
      .select("*")
      .order("display_order", { ascending: true });
    if (!includeInactive) q = q.eq("is_active", true);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data as unknown as PGPaymentMethod[]).map(pgPaymentMethod);
  }

  const { db } = await import("@/lib/db");
  const rows = await db.paymentMethod.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    bankName: r.bankName,
    accountHolder: r.accountHolder,
    accountNumber: r.accountNumber,
    clabe: r.clabe,
    swift: r.swift,
    instructions: r.instructions,
    isActive: r.isActive,
    displayOrder: r.displayOrder,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

/* RENDIMIENTO — cuentas de pago activas (RootLayout + /api/settings +
 * provider de pagos). Caché 1 h, invalidada al mutar payment_methods.
 * JSON puro (createdAt/updatedAt ISO) — mismo shape que el mapeo del
 * layout, así RootLayout deja de mapear campo por campo. */
export type PaymentAccountPublicCached = {
  id: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  clabe: string;
  swift: string;
  instructions: string;
  displayOrder: number;
};

export async function listActivePaymentAccounts(): Promise<
  PaymentAccountPublicCached[]
> {
  return getOrSet<PaymentAccountPublicCached[]>(
    "settings",
    "payment-accounts:active",
    CACHE_TTL.settings,
    async () => {
      const rows = await listPaymentMethods(false);
      return rows.map((a) => ({
        id: a.id,
        bankName: a.bankName,
        accountHolder: a.accountHolder,
        accountNumber: a.accountNumber,
        clabe: a.clabe,
        swift: a.swift,
        instructions: a.instructions,
        displayOrder: a.displayOrder,
      }));
    }
  );
}

export async function createPaymentMethod(
  input: PaymentMethodInput
): Promise<RowPaymentMethod> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGPaymentMethod>(
      `insert into payment_methods
         (bank_name, account_holder, account_number, clabe, swift, instructions, is_active, display_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
      [
        input.bankName,
        input.accountHolder,
        input.accountNumber ?? "",
        input.clabe ?? "",
        input.swift ?? "",
        input.instructions ?? "",
        input.isActive ?? true,
        input.displayOrder ?? 0,
      ]
    );
    void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
    return pgPaymentMethod(rows[0]);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("payment_methods")
      .insert({
        bank_name: input.bankName,
        account_holder: input.accountHolder,
        account_number: input.accountNumber ?? "",
        clabe: input.clabe ?? "",
        swift: input.swift ?? "",
        instructions: input.instructions ?? "",
        is_active: input.isActive ?? true,
        display_order: input.displayOrder ?? 0,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
    return pgPaymentMethod(data as unknown as PGPaymentMethod);
  }

  const { db } = await import("@/lib/db");
  const row = await db.paymentMethod.create({
    data: {
      bankName: input.bankName,
      accountHolder: input.accountHolder,
      accountNumber: input.accountNumber ?? "",
      clabe: input.clabe ?? "",
      swift: input.swift ?? "",
      instructions: input.instructions ?? "",
      isActive: input.isActive ?? true,
      displayOrder: input.displayOrder ?? 0,
    },
  });
  void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updatePaymentMethod(
  id: string,
  patch: Partial<PaymentMethodInput>
): Promise<RowPaymentMethod | null> {
  if (DATA_BACKEND === "postgres") {
    const sets: string[] = ["updated_at = now()"];
    const params: unknown[] = [];
    const push = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (patch.bankName !== undefined) push("bank_name", patch.bankName);
    if (patch.accountHolder !== undefined) push("account_holder", patch.accountHolder);
    if (patch.accountNumber !== undefined) push("account_number", patch.accountNumber);
    if (patch.clabe !== undefined) push("clabe", patch.clabe);
    if (patch.swift !== undefined) push("swift", patch.swift);
    if (patch.instructions !== undefined) push("instructions", patch.instructions);
    if (patch.isActive !== undefined) push("is_active", patch.isActive);
    if (patch.displayOrder !== undefined) push("display_order", patch.displayOrder);
    params.push(id);
    const rows = await pgQuery<PGPaymentMethod>(
      `update payment_methods set ${sets.join(", ")} where id = $${params.length} returning *`,
      params
    );
    void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
    return rows[0] ? pgPaymentMethod(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.bankName !== undefined) update.bank_name = patch.bankName;
    if (patch.accountHolder !== undefined) update.account_holder = patch.accountHolder;
    if (patch.accountNumber !== undefined) update.account_number = patch.accountNumber;
    if (patch.clabe !== undefined) update.clabe = patch.clabe;
    if (patch.swift !== undefined) update.swift = patch.swift;
    if (patch.instructions !== undefined) update.instructions = patch.instructions;
    if (patch.isActive !== undefined) update.is_active = patch.isActive;
    if (patch.displayOrder !== undefined) update.display_order = patch.displayOrder;
    const { data, error } = await sb()
      .from("payment_methods")
      .update(update)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
    return data ? pgPaymentMethod(data as unknown as PGPaymentMethod) : null;
  }

  const { db } = await import("@/lib/db");
  const row = await db.paymentMethod.update({
    where: { id },
    data: {
      ...(patch.bankName !== undefined ? { bankName: patch.bankName } : {}),
      ...(patch.accountHolder !== undefined ? { accountHolder: patch.accountHolder } : {}),
      ...(patch.accountNumber !== undefined ? { accountNumber: patch.accountNumber } : {}),
      ...(patch.clabe !== undefined ? { clabe: patch.clabe } : {}),
      ...(patch.swift !== undefined ? { swift: patch.swift } : {}),
      ...(patch.instructions !== undefined ? { instructions: patch.instructions } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.displayOrder !== undefined ? { displayOrder: patch.displayOrder } : {}),
    },
  });
  void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function deletePaymentMethod(id: string): Promise<boolean> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ id: string }>(
      "delete from payment_methods where id = $1 returning id",
      [id]
    );
    void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
    return rows.length > 0;
  }

  if (DATA_BACKEND === "supabase") {
    const { error, count } = await sb()
      .from("payment_methods")
      .delete({ count: "exact" })
      .eq("id", id);
    if (error) throw new Error(error.message);
    void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
    return (count ?? 0) > 0;
  }

  const { db } = await import("@/lib/db");
  const res = await db.paymentMethod.deleteMany({ where: { id } });
  void cacheInvalidateNamespace("settings"); /* payment-accounts:active */
  return res.count > 0;
}

/* ---------- payments ---------- */

/** Referencia única de pago FU-XXXXXX (colisiones reintentadas en BD). */
export async function generatePaymentReference(): Promise<string> {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let i = 0; i < 40; i++) {
    let code = "";
    for (let j = 0; j < 6; j++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const reference = `FU-${code}`;
    const existing = await findPaymentByReference(reference);
    if (!existing) return reference;
  }
  // 40 colisiones seguidas es estadísticamente imposible; fallback único.
  return `FU-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export async function createPayment(input: NewPaymentInput): Promise<RowPayment> {
  if (DATA_BACKEND === "postgres") {
    /* RETURNING no admite alias de tabla: columnas sin el prefijo "p."
     * (PAYMENT_SELECT_COLS es para SELECTs con alias "p"). */
    const rows = await pgQuery<PGPayment>(
      `insert into payments (order_id, method_id, amount, currency, reference, attempt, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id, order_id, method_id, amount, currency, reference,
                 attempt, status, comprobante_name, comprobante_type,
                 expires_at, validated_by, validated_at, rejection_reason,
                 created_at, updated_at`,
      [
        input.orderId,
        input.methodId ?? null,
        input.amount,
        input.currency ?? "MXN",
        input.reference,
        input.attempt ?? 1,
        input.expiresAt,
      ]
    );
    return pgPayment(rows[0]);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("payments")
      .insert({
        order_id: input.orderId,
        method_id: input.methodId ?? null,
        amount: input.amount,
        currency: input.currency ?? "MXN",
        reference: input.reference,
        attempt: input.attempt ?? 1,
        expires_at: input.expiresAt,
      })
      .select(PAYMENT_SELECT_COLS.trim())
      .single();
    if (error) throw new Error(error.message);
    return pgPayment(data as unknown as PGPayment);
  }

  const { db } = await import("@/lib/db");
  const row = await db.payment.create({
    data: {
      orderId: input.orderId,
      methodId: input.methodId ?? null,
      amount: input.amount,
      currency: input.currency ?? "MXN",
      reference: input.reference,
      attempt: input.attempt ?? 1,
      expiresAt: new Date(input.expiresAt),
    },
  });
  return paymentFromPrisma(row);
}

 
function paymentFromPrisma(row: any): RowPayment {
  return {
    id: row.id,
    orderId: row.orderId,
    methodId: row.methodId ?? null,
    amount: row.amount,
    currency: row.currency,
    reference: row.reference,
    attempt: row.attempt,
    status: row.status,
    comprobanteName: row.comprobanteName ?? null,
    comprobanteType: row.comprobanteType ?? null,
    hasComprobante: Boolean(row.comprobanteName),
    expiresAt: row.expiresAt.toISOString(),
    validatedBy: row.validatedBy ?? null,
    validatedAt: row.validatedAt ? row.validatedAt.toISOString() : null,
    rejectionReason: row.rejectionReason ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
 

export async function findPaymentByReference(
  reference: string
): Promise<RowPayment | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGPayment>(
      `select ${PAYMENT_SELECT_COLS} from payments p where p.reference = $1 limit 1`,
      [reference]
    );
    return rows[0] ? pgPayment(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("payments")
      .select(PAYMENT_SELECT_COLS.trim())
      .eq("reference", reference)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? pgPayment(data as unknown as PGPayment) : null;
  }

  const { db } = await import("@/lib/db");
  const row = await db.payment.findUnique({ where: { reference } });
  return row ? paymentFromPrisma(row) : null;
}

/** Último intento de pago de un pedido (para saber qué mostrar al cliente). */
export async function findLatestPaymentByOrderId(
  orderId: string
): Promise<RowPayment | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGPayment>(
      `select ${PAYMENT_SELECT_COLS} from payments p
         where p.order_id = $1 order by p.created_at desc limit 1`,
      [orderId]
    );
    return rows[0] ? pgPayment(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("payments")
      .select(PAYMENT_SELECT_COLS.trim())
      .eq("order_id", orderId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? pgPayment(data as unknown as PGPayment) : null;
  }

  const { db } = await import("@/lib/db");
  const row = await db.payment.findFirst({
    where: { orderId },
    orderBy: { createdAt: "desc" },
  });
  return row ? paymentFromPrisma(row) : null;
}

/** Pagos con contexto del pedido — panel de administración. */
export async function listPayments(
  filters?: {
    status?: "pendiente" | "validado" | "rechazado";
    orderId?: string;
  },
  limit = 200
): Promise<RowPayment[]> {
  const take = clampListLimit(limit);
  if (DATA_BACKEND === "postgres") {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filters?.status) {
      params.push(filters.status);
      where.push(`p.status = $${params.length}`);
    }
    if (filters?.orderId) {
      params.push(filters.orderId);
      where.push(`p.order_id = $${params.length}`);
    }
    const rows = await pgQuery<PGPayment>(
      `select ${PAYMENT_SELECT_COLS}${PAYMENT_JOIN_COLS}
         from payments p join orders o on o.id = p.order_id
         ${where.length ? `where ${where.join(" and ")}` : ""}
         order by p.created_at desc limit $${params.length + 1}`,
      [...params, take]
    );
    return rows.map(pgPayment);
  }

  if (DATA_BACKEND === "supabase") {
    let q = sb()
      .from("payments")
      .select(
        `${PAYMENT_SELECT_COLS.trim().replace(/p\./g, "payments.").replace(/, /g, ", ")}, orders(reference,status,customer,email,phone,total)`
      )
      .order("created_at", { ascending: false });
    if (filters?.status) q = q.eq("status", filters.status);
    if (filters?.orderId) q = q.eq("order_id", filters.orderId);
    q = q.limit(take);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data as unknown as Record<string, unknown>[]).map((r) =>
      pgPayment({
        ...(r as unknown as PGPayment),
        order_reference: (r.orders as Record<string, unknown> | undefined)
          ?.reference as string | undefined,
        order_status: (r.orders as Record<string, unknown> | undefined)
          ?.status as string | undefined,
        order_customer: (r.orders as Record<string, unknown> | undefined)
          ?.customer as string | undefined,
        order_email: (r.orders as Record<string, unknown> | undefined)
          ?.email as string | null | undefined,
        order_phone: (r.orders as Record<string, unknown> | undefined)
          ?.phone as string | undefined,
        order_total: (r.orders as Record<string, unknown> | undefined)
          ?.total as number | undefined,
      })
    );
  }

  const { db } = await import("@/lib/db");
  const rows = await db.payment.findMany({
    where: {
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.orderId ? { orderId: filters.orderId } : {}),
    },
    include: { order: true },
    orderBy: { createdAt: "desc" },
    take,
  });
  return rows.map((row) => ({
    ...paymentFromPrisma(row),
    orderReference: row.order.reference,
    orderStatus: row.order.status,
    customer: row.order.customer,
    email: row.order.email,
    phone: row.order.phone,
    orderTotal: row.order.total,
  }));
}

/** Pagos de varios pedidos — enriquece /api/orders/mine sin el comprobante. */
export async function listPaymentsByOrderIds(
  orderIds: string[]
): Promise<RowPayment[]> {
  if (orderIds.length === 0) return [];

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGPayment>(
      `select ${PAYMENT_SELECT_COLS} from payments p
         where p.order_id = any($1::text[]) order by p.created_at desc`,
      [orderIds]
    );
    return rows.map(pgPayment);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("payments")
      .select(PAYMENT_SELECT_COLS.trim())
      .in("order_id", orderIds)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data as unknown as PGPayment[]).map(pgPayment);
  }

  const { db } = await import("@/lib/db");
  const rows = await db.payment.findMany({
    where: { orderId: { in: orderIds } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(paymentFromPrisma);
}

export async function updatePayment(
  id: string,
  patch: PaymentPatch
): Promise<RowPayment | null> {
  if (DATA_BACKEND === "postgres") {
    const sets: string[] = ["updated_at = now()"];
    const params: unknown[] = [];
    const push = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (patch.status !== undefined) push("status", patch.status);
    if (patch.comprobanteUrl !== undefined)
      push("comprobante_url", encryptPaymentComprobante(patch.comprobanteUrl));
    if (patch.comprobanteName !== undefined) push("comprobante_name", patch.comprobanteName);
    if (patch.comprobanteType !== undefined) push("comprobante_type", patch.comprobanteType);
    if (patch.validatedBy !== undefined) push("validated_by", patch.validatedBy);
    if (patch.validatedAt !== undefined) push("validated_at", patch.validatedAt);
    if (patch.rejectionReason !== undefined) push("rejection_reason", patch.rejectionReason);
    params.push(id);
    const rows = await pgQuery<PGPayment>(
      /* RETURNING/UPDATE no admite alias: columnas sin el prefijo "p." */
      `update payments set ${sets.join(", ")} where id = $${params.length}
       returning id, order_id, method_id, amount, currency, reference,
                 attempt, status, comprobante_name, comprobante_type,
                 expires_at, validated_by, validated_at, rejection_reason,
                 created_at, updated_at`,
      params
    );
    return rows[0] ? pgPayment(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.status !== undefined) update.status = patch.status;
    if (patch.comprobanteUrl !== undefined)
      update.comprobante_url = encryptPaymentComprobante(patch.comprobanteUrl);
    if (patch.comprobanteName !== undefined) update.comprobante_name = patch.comprobanteName;
    if (patch.comprobanteType !== undefined) update.comprobante_type = patch.comprobanteType;
    if (patch.validatedBy !== undefined) update.validated_by = patch.validatedBy;
    if (patch.validatedAt !== undefined) update.validated_at = patch.validatedAt;
    if (patch.rejectionReason !== undefined) update.rejection_reason = patch.rejectionReason;
    const { data, error } = await sb()
      .from("payments")
      .update(update)
      .eq("id", id)
      .select(PAYMENT_SELECT_COLS.trim())
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? pgPayment(data as unknown as PGPayment) : null;
  }

  const { db } = await import("@/lib/db");
  const row = await db.payment.update({
    where: { id },
    data: {
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.comprobanteUrl !== undefined
        ? { comprobanteUrl: encryptPaymentComprobante(patch.comprobanteUrl) }
        : {}),
      ...(patch.comprobanteName !== undefined ? { comprobanteName: patch.comprobanteName } : {}),
      ...(patch.comprobanteType !== undefined ? { comprobanteType: patch.comprobanteType } : {}),
      ...(patch.validatedBy !== undefined ? { validatedBy: patch.validatedBy } : {}),
      ...(patch.validatedAt !== undefined
        ? { validatedAt: patch.validatedAt ? new Date(patch.validatedAt) : null }
        : {}),
      ...(patch.rejectionReason !== undefined ? { rejectionReason: patch.rejectionReason } : {}),
    },
  });
  return paymentFromPrisma(row);
}

/** Contenido del comprobante — SOLO bajo demanda (pesa hasta ~7MB). */
export async function getPaymentComprobante(
  paymentId: string
): Promise<{ dataUrl: string | null; name: string | null; type: string | null } | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{
      comprobante_url: string | null;
      comprobante_name: string | null;
      comprobante_type: string | null;
    }>(
      "select comprobante_url, comprobante_name, comprobante_type from payments where id = $1 limit 1",
      [paymentId]
    );
    if (!rows[0]) return null;
    return {
      dataUrl: decryptPaymentComprobante(rows[0].comprobante_url),
      name: rows[0].comprobante_name,
      type: rows[0].comprobante_type,
    };
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("payments")
      .select("comprobante_url, comprobante_name, comprobante_type")
      .eq("id", paymentId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      dataUrl: decryptPaymentComprobante(
        (data as Record<string, string | null>).comprobante_url
      ),
      name: (data as Record<string, string | null>).comprobante_name,
      type: (data as Record<string, string | null>).comprobante_type,
    };
  }

  const { db } = await import("@/lib/db");
  const row = await db.payment.findUnique({
    where: { id: paymentId },
    select: {
      comprobanteUrl: true,
      comprobanteName: true,
      comprobanteType: true,
    },
  });
  if (!row) return null;
  return {
    dataUrl: decryptPaymentComprobante(row.comprobanteUrl),
    name: row.comprobanteName,
    type: row.comprobanteType,
  };
}

/** Conteo de pagos pendientes de validación — tarjeta del panel. */
export async function countPendingPayments(): Promise<number> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ n: string }>(
      "select count(*)::text as n from payments where status = 'pendiente'"
    );
    return Number(rows[0]?.n ?? 0);
  }

  if (DATA_BACKEND === "supabase") {
    const { count, error } = await sb()
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("status", "pendiente");
    if (error) throw new Error(error.message);
    return count ?? 0;
  }

  const { db } = await import("@/lib/db");
  return db.payment.count({ where: { status: "pendiente" } });
}

/* =====================================================================
 * SUSCRIPTORES · DOBLE OPT-IN (compliance LFPDPPP Art. 24)
 * ===================================================================== */

/**
 * Registra la intención de suscripción (doble opt-in): crea/reemplaza la
 * fila en estado PENDING con token de confirmación. No se considera
 * suscrito hasta confirmSubscriberByToken.
 */
export async function createPendingSubscriber(
  name: string,
  email: string,
  source = "footer"
): Promise<{ token: string; alreadyConfirmed: boolean }> {
  const normalized = email.trim().toLowerCase();
  const token = randomBytes(24).toString("base64url");

  if (DATA_BACKEND === "postgres") {
    const existing = await pgQuery<{ status: string }>(
      "select status from subscribers where email = $1 limit 1",
      [normalized]
    );
    if (existing[0]?.status === "CONFIRMED") {
      return { token: "", alreadyConfirmed: true };
    }
    await pgQuery(
      `insert into subscribers (name, email, source, status, confirm_token, confirmed_at)
       values ($1, $2, $3, 'PENDING', $4, null)
       on conflict (email) do update set
         name = excluded.name, source = excluded.source,
         status = 'PENDING', confirm_token = excluded.confirm_token,
         confirmed_at = null, created_at = now()`,
      [name.trim(), normalized, source, token]
    );
    return { token, alreadyConfirmed: false };
  }

  if (DATA_BACKEND === "supabase") {
    const { data } = await sb()
      .from("subscribers")
      .select("status")
      .eq("email", normalized)
      .maybeSingle();
    if ((data as { status?: string } | null)?.status === "CONFIRMED") {
      return { token: "", alreadyConfirmed: true };
    }
    const { error } = await sb().from("subscribers").upsert(
      {
        name: name.trim(),
        email: normalized,
        source,
        status: "PENDING",
        confirm_token: token,
        confirmed_at: null,
      },
      { onConflict: "email" }
    );
    if (error) throw new Error(error.message);
    return { token, alreadyConfirmed: false };
  }

  const { db } = await import("@/lib/db");
  const existing = await db.subscriber.findUnique({
    where: { email: normalized },
  });
  if (existing?.status === "CONFIRMED") {
    return { token: "", alreadyConfirmed: true };
  }
  await db.subscriber.upsert({
    where: { email: normalized },
    update: {
      name: name.trim(),
      source,
      status: "PENDING",
      confirmToken: token,
      confirmedAt: null,
    },
    create: {
      name: name.trim(),
      email: normalized,
      source,
      status: "PENDING",
      confirmToken: token,
    },
  });
  return { token, alreadyConfirmed: false };
}

/** Confirma la suscripción vía token (doble opt-in). */
export async function confirmSubscriberByToken(
  token: string
): Promise<{ email: string; name: string } | null> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ id: string; email: string; name: string }>(
      "select id, email, name from subscribers where confirm_token = $1 limit 1",
      [token]
    );
    if (!rows[0]) return null;
    await pgQuery(
      "update subscribers set status = 'CONFIRMED', confirmed_at = now(), confirm_token = null where id = $1",
      [rows[0].id]
    );
    return { email: rows[0].email, name: rows[0].name };
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("subscribers")
      .select("id, email, name")
      .eq("confirm_token", token)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const row = data as { id: string; email: string; name: string };
    const { error: updErr } = await sb()
      .from("subscribers")
      .update({
        status: "CONFIRMED",
        confirmed_at: new Date().toISOString(),
        confirm_token: null,
      })
      .eq("id", row.id);
    if (updErr) throw new Error(updErr.message);
    return { email: row.email, name: row.name };
  }

  const { db } = await import("@/lib/db");
  const row = await db.subscriber.findUnique({ where: { confirmToken: token } });
  if (!row) return null;
  await db.subscriber.update({
    where: { id: row.id },
    data: { status: "CONFIRMED", confirmedAt: new Date(), confirmToken: null },
  });
  return { email: row.email, name: row.name };
}

/** Compatibilidad: suscripción directa confirmada (usos internos). */
export async function upsertSubscriber(
  name: string,
  email: string,
  source = "footer"
): Promise<void> {
  const normalized = email.trim().toLowerCase();

  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into subscribers (name, email, source, status, confirmed_at)
       values ($1, $2, $3, 'CONFIRMED', now())
       on conflict (email) do update set name = excluded.name,
         status = 'CONFIRMED', confirmed_at = now()`,
      [name.trim(), normalized, source]
    );
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const { error } = await sb().from("subscribers").upsert(
      {
        name: name.trim(),
        email: normalized,
        source,
        status: "CONFIRMED",
        confirmed_at: new Date().toISOString(),
      },
      { onConflict: "email" }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const { db } = await import("@/lib/db");
  await db.subscriber.upsert({
    where: { email: normalized },
    update: { name: name.trim(), status: "CONFIRMED", confirmedAt: new Date() },
    create: {
      name: name.trim(),
      email: normalized,
      source,
      status: "CONFIRMED",
      confirmedAt: new Date(),
    },
  });
}

export async function listSubscribers(limit = 200): Promise<RowSubscriber[]> {
  const take = clampListLimit(limit);
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGSubscriber>(
      "select * from subscribers order by created_at desc limit $1",
      [take]
    );
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      source: s.source,
      status: s.status ?? "CONFIRMED",
      confirmedAt: isoNullable(s.confirmed_at),
      createdAt: iso(s.created_at),
    }));
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("subscribers")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(take);
    if (error) throw new Error(error.message);
    return (data as SBSubscriber[]).map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      source: s.source,
      status: (s as { status?: string }).status ?? "CONFIRMED",
      confirmedAt:
        (s as { confirmed_at?: string }).confirmed_at ?? null,
      createdAt: s.created_at,
    }));
  }

  const { db } = await import("@/lib/db");
  const rows = await db.subscriber.findMany({
    orderBy: { createdAt: "desc" },
    take,
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    email: s.email,
    source: s.source,
    status: s.status,
    confirmedAt: s.confirmedAt?.toISOString() ?? null,
    createdAt: s.createdAt.toISOString(),
  }));
}

/* =====================================================================
 * SEGURIDAD · AUDIT LOG, REVOCACIÓN DE SESIONES Y CAMPOS DE USUARIO
 * ===================================================================== */

export type AuditEntryInput = {
  userId?: string | null;
  userEmail?: string | null;
  action: string;
  resource?: string | null;
  details?: unknown;
  ip?: string | null;
  userAgent?: string | null;
};

export type AuditListFilters = {
  userEmail?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
};

function auditDetailsJson(details: unknown): string | null {
  if (details === undefined || details === null) return null;
  try {
    return JSON.stringify(details);
  } catch {
    return String(details);
  }
}

/** Registra un evento en audit_logs (nunca lanza: falla en silencio). */
export async function writeAuditLog(entry: AuditEntryInput): Promise<void> {
  const resource = entry.resource ?? null;
  const ip = entry.ip ?? null;
  const userAgent = entry.userAgent ?? null;
  const userId = entry.userId ?? null;
  const userEmail = entry.userEmail ?? null;
  const detailsJson = auditDetailsJson(entry.details);

  try {
    if (DATA_BACKEND === "postgres") {
      await pgQuery(
        `insert into audit_logs (user_id, user_email, action, resource, details, ip, user_agent)
         values ($1, $2, $3, $4, $5::jsonb, $6, $7)`,
        [userId, userEmail, entry.action, resource, detailsJson, ip, userAgent]
      );
      return;
    }

    if (DATA_BACKEND === "supabase") {
      const { error } = await sb().from("audit_logs").insert({
        user_id: userId,
        user_email: userEmail,
        action: entry.action,
        resource,
        details: entry.details ?? null,
        ip,
        user_agent: userAgent,
      });
      if (error) throw new Error(error.message);
      return;
    }

    const { db } = await import("@/lib/db");
    await db.auditLog.create({
      data: {
        userId,
        userEmail,
        action: entry.action,
        resource,
        details: detailsJson,
        ip,
        userAgent,
      },
    });
  } catch (error) {
    // La auditoría no debe romper la acción principal.
    console.error("[data] writeAuditLog:", error);
  }
}

/** Historial de auditoría con filtros (panel admin). */
export async function listAuditLogs(
  filters: AuditListFilters
): Promise<RowAuditLog[]> {
  const limit = Math.min(Math.max(filters.limit ?? 100, 1), 500);
  const from = filters.from ? new Date(filters.from) : null;
  const to = filters.to ? new Date(filters.to) : null;

  if (DATA_BACKEND === "postgres") {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (clause: string, value: unknown) => {
      params.push(value);
      where.push(clause.replace("?", `$${params.length}`));
    };
    if (filters.userEmail) add("user_email = ?", filters.userEmail.trim().toLowerCase());
    if (filters.action) add("action = ?", filters.action.trim());
    if (from && !Number.isNaN(from.valueOf())) add("created_at >= ?", from.toISOString());
    if (to && !Number.isNaN(to.valueOf())) {
      const end = new Date(to);
      if (!Number.isNaN(end.valueOf())) {
        end.setHours(23, 59, 59, 999);
        add("created_at <= ?", end.toISOString());
      }
    }
    const whereSql = where.length ? `where ${where.join(" and ")}` : "";
    const rows = await pgQuery<PGAuditLog>(
      `select * from audit_logs ${whereSql} order by created_at desc limit ${limit}`,
      params
    );
    return rows.map(pgAuditLog);
  }

  if (DATA_BACKEND === "supabase") {
    let q = sb()
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (filters.userEmail) q = q.eq("user_email", filters.userEmail.trim().toLowerCase());
    if (filters.action) q = q.eq("action", filters.action.trim());
    if (from && !Number.isNaN(new Date(from).valueOf())) {
      q = q.gte("created_at", new Date(from).toISOString());
    }
    if (to && !Number.isNaN(new Date(to).valueOf())) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      q = q.lte("created_at", end.toISOString());
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Array<Record<string, unknown> & {
      id: string;
      action: string;
      created_at: string;
    }>;
    return rows.map(
      (r) =>
        ({
          id: r.id,
          userId: (r.user_id as string | null) ?? null,
          userEmail: (r.user_email as string | null) ?? null,
          action: r.action,
          resource: (r.resource as string | null) ?? null,
          details: r.details ?? null,
          ip: (r.ip as string | null) ?? null,
          userAgent: (r.user_agent as string | null) ?? null,
          createdAt: r.created_at,
        }) as RowAuditLog
    );
  }

  const { db } = await import("@/lib/db");
  const fromDate = from && !Number.isNaN(new Date(from).valueOf()) ? new Date(from) : null;
  const toDate =
    to && !Number.isNaN(new Date(to).valueOf())
      ? (() => {
          const end = new Date(to);
          end.setHours(23, 59, 59, 999);
          return end;
        })()
      : null;
  const createdAt =
    fromDate && toDate ? { gte: fromDate, lte: toDate } : fromDate ? { gte: fromDate } : toDate ? { lte: toDate } : undefined;

  const rows = await db.auditLog.findMany({
    where: {
      ...(filters.userEmail
        ? { userEmail: filters.userEmail.trim().toLowerCase() }
        : {}),
      ...(filters.action ? { action: filters.action.trim() } : {}),
      ...(createdAt ? { createdAt } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    userEmail: r.userEmail,
    action: r.action,
    resource: r.resource,
    details: r.details ? JSON.parse(r.details) : null,
    ip: r.ip,
    userAgent: r.userAgent,
    createdAt: r.createdAt.toISOString(),
  }));
}

/* ---------- Revocación de sesiones (logout) ---------- */

export async function revokeSid(sid: string, expiresAt: string): Promise<void> {
  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into revoked_tokens (sid, expires_at) values ($1, $2)
       on conflict (sid) do update set expires_at = excluded.expires_at`,
      [sid, expiresAt]
    );
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const { error } = await sb().from("revoked_tokens").upsert(
      { sid, expires_at: expiresAt, created_at: new Date().toISOString() },
      { onConflict: "sid" }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const { db } = await import("@/lib/db");
  await db.revokedToken.upsert({
    where: { sid },
    update: { expiresAt: new Date(expiresAt) },
    create: { sid, expiresAt: new Date(expiresAt) },
  });
  // Limpieza oportunista de revocaciones caducadas.
  try {
    await db.revokedToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  } catch {
    /* no crítico */
  }
}

/** ¿Está revocado este sid? (comprobado en cada getSessionUser) */
export async function isSidRevoked(sid: string): Promise<boolean> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ sid: string }>(
      "select sid from revoked_tokens where sid = $1 and expires_at > now() limit 1",
      [sid]
    );
    return rows.length > 0;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("revoked_tokens")
      .select("sid")
      .eq("sid", sid)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (error) throw new Error(error.message);
    return Boolean(data);
  }

  const { db } = await import("@/lib/db");
  const row = await db.revokedToken.findUnique({ where: { sid } });
  if (!row) return false;
  if (row.expiresAt.getTime() <= Date.now()) return false;
  return true;
}

/* ---------- Campos de seguridad del usuario ---------- */

export type UserSecurityPatch = {
  passwordHash?: string;
  totpSecret?: string | null;
  totpEnabled?: boolean;
};

/** Actualiza hash de contraseña y/o estado 2FA de un usuario. */
/* ---------- Envoltorio de caché de sesión (escalabilidad) ----------
 * Toda mutación de usuario invalida su snapshot cacheado (sessions:
 * perfil, rol, bloqueos) para que la sesión refleje el cambio al instante. */
async function withUserInvalidation<T>(
  userId: string,
  fn: () => Promise<T>
): Promise<T> {
  const result = await fn();
  await invalidateUser(userId);
  return result;
}

export async function updateUserSecurity(
  userId: string,
  patch: UserSecurityPatch
): Promise<RowUser | null> {
  return withUserInvalidation(userId, async () => {
  const user = await findUserById(userId);
  if (!user) return null;

  if (DATA_BACKEND === "postgres") {
    const sets: string[] = [];
    const params: unknown[] = [userId];
    if (patch.passwordHash !== undefined) {
      params.push(patch.passwordHash);
      sets.push(`password_hash = $${params.length}`);
    }
    if (patch.totpSecret !== undefined) {
      params.push(patch.totpSecret);
      sets.push(`totp_secret = $${params.length}`);
    }
    if (patch.totpEnabled !== undefined) {
      params.push(patch.totpEnabled);
      sets.push(`totp_enabled = $${params.length}`);
    }
    const rows = await pgQuery<PGUser>(
      `update users set ${sets.join(", ")} where id = $1 returning *`,
      params
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const update: Record<string, unknown> = {};
    if (patch.passwordHash !== undefined) update.password_hash = patch.passwordHash;
    if (patch.totpSecret !== undefined) update.totp_secret = patch.totpSecret;
    if (patch.totpEnabled !== undefined) update.totp_enabled = patch.totpEnabled;
    const { data, error } = await sb()
      .from("users")
      .update(update)
      .eq("id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }

  const { db } = await import("@/lib/db");
  const updated = await db.user.update({
    where: { id: userId },
    data: {
      ...(patch.passwordHash !== undefined
        ? { passwordHash: patch.passwordHash }
        : {}),
      ...(patch.totpSecret !== undefined ? { totpSecret: patch.totpSecret } : {}),
      ...(patch.totpEnabled !== undefined
        ? { totpEnabled: patch.totpEnabled }
        : {}),
    },
  });
  return rowFromPrismaUser(updated);
  });
}

/* =====================================================================
 * RBAC GRANULAR — roles, role_permissions, user_roles
 *
 * Modelo:
 *   roles(id, name, description, position)
 *   role_permissions(role_id, resource, actions[])   — actions CSV
 *   user_roles(user_id, role_id, assigned_by, assigned_at)
 *
 * Recursos: products · orders · users · subscribers · settings · audit_logs
 * Acciones: read · create · update · delete · export
 *
 * El seed es IDEMPOTENTE (ensureRbacSeed) y crea también las tablas en el
 * backend Postgres si aún no existen (migración en caliente). El rol
 * superadmin se asigna automáticamente a ADMIN_EMAIL si no tiene ninguno.
 * ===================================================================== */

export const RBAC_RESOURCES = [
  "products",
  "orders",
  "users",
  "subscribers",
  "settings",
  "audit_logs",
] as const;

export type RbacResource = (typeof RBAC_RESOURCES)[number];

export const RBAC_ACTIONS = ["read", "create", "update", "delete", "export"] as const;
export type RbacAction = (typeof RBAC_ACTIONS)[number];

export type PermissionMap = Record<string, string[]>;

export const ALL_PERMISSIONS: PermissionMap = Object.fromEntries(
  RBAC_RESOURCES.map((r) => [r, [...RBAC_ACTIONS]])
);

export const ROLE_SEED: {
  id: string;
  name: string;
  description: string;
  position: number;
  permissions: PermissionMap;
}[] = [
  {
    id: "superadmin",
    name: "Superadministrador",
    description: "Acceso total + gestión de usuarios y roles",
    position: 1,
    permissions: ALL_PERMISSIONS,
  },
  {
    id: "admin",
    name: "Administrador",
    description: "Catálogo, pedidos, clientes y configuración",
    position: 2,
    permissions: {
      products: ["read", "create", "update", "delete"],
      orders: ["read", "update"],
      users: ["read", "create", "update"],
      subscribers: ["read", "delete"],
      settings: ["read", "update"],
      audit_logs: ["read"],
    },
  },
  {
    id: "editor",
    name: "Editor de catálogo",
    description: "Solo catálogo (CRUD productos, sin precios ni pedidos)",
    position: 3,
    permissions: {
      products: ["read", "create", "update", "delete"],
    },
  },
  {
    id: "finance",
    name: "Finanzas",
    description: "Pedidos y reportes financieros",
    position: 4,
    permissions: {
      orders: ["read", "update", "export"],
    },
  },
  {
    id: "support",
    name: "Soporte / Ventas",
    description: "Lectura de pedidos + gestión de clientes",
    position: 5,
    permissions: {
      orders: ["read"],
      users: ["read", "create", "update"],
      subscribers: ["read"],
    },
  },
  {
    id: "customer",
    name: "Cliente",
    description: "Cuenta estándar de comprador",
    position: 6,
    permissions: {},
  },
];

export type RowRole = {
  id: string;
  name: string;
  description: string;
  position: number;
  permissions: PermissionMap;
};

export type RowUserWithRoles = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  roles: string[];
  createdAt: string;
};

/* ---------- Seed idempotente (una vez por proceso) ---------- */

let rbacSeedPromise: Promise<void> | null = null;

export function ensureRbacSeed(): Promise<void> {
  if (!rbacSeedPromise) {
    rbacSeedPromise = seedRbac().catch((error) => {
      rbacSeedPromise = null; // permite reintentar en la siguiente petición
      throw error;
    });
  }
  return rbacSeedPromise;
}

async function seedRbac(): Promise<void> {
  if (DATA_BACKEND === "postgres") {
    await seedRbacPostgres();
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const client = sb();
    for (const role of ROLE_SEED) {
      const { error } = await client.from("roles").upsert(
        {
          id: role.id,
          name: role.name,
          description: role.description,
          position: role.position,
        },
        { onConflict: "id" }
      );
      if (error) throw new Error(error.message);
      for (const [resource, actions] of Object.entries(role.permissions)) {
        const { error: perr } = await client.from("role_permissions").upsert(
          { role_id: role.id, resource, actions: actions.join(",") },
          { onConflict: "role_id,resource" }
        );
        if (perr) throw new Error(perr.message);
      }
    }
    await assignInitialSuperadmin();
    return;
  }

  // local (Prisma + SQLite)
  const { db } = await import("@/lib/db");
  for (const role of ROLE_SEED) {
    await db.role.upsert({
      where: { id: role.id },
      update: { name: role.name, description: role.description, position: role.position },
      create: {
        id: role.id,
        name: role.name,
        description: role.description,
        position: role.position,
      },
    });
    for (const [resource, actions] of Object.entries(role.permissions)) {
      await db.rolePermission.upsert({
        where: { roleId_resource: { roleId: role.id, resource } },
        update: { actions: actions.join(",") },
        create: { roleId: role.id, resource, actions: actions.join(",") },
      });
    }
  }
  await assignInitialSuperadmin();
}

/** DDL en caliente para el backend Postgres + seeds + superadmin inicial. */
async function seedRbacPostgres(): Promise<void> {
  await pgQuery(`
    create table if not exists roles (
      id          text primary key,
      name        text not null,
      description text not null default '',
      position    integer not null default 0
    )`);
  await pgQuery(`
    create table if not exists role_permissions (
      role_id  text not null references roles(id) on delete cascade,
      resource text not null,
      actions  text not null default 'read',
      primary key (role_id, resource)
    )`);
  await pgQuery(`
    create table if not exists user_roles (
      id          text primary key default gen_random_uuid()::text,
      user_id     text not null references users(id) on delete cascade,
      role_id     text not null references roles(id) on delete cascade,
      assigned_by text,
      assigned_at timestamptz not null default now(),
      unique (user_id, role_id)
    )`);
  await pgQuery(
    "create index if not exists user_roles_user_id_idx on user_roles(user_id)"
  );

  // users.role admite los nombres de rol en mayúsculas (antes solo CLIENTE/ADMIN)
  await pgQuery(`alter table users drop constraint if exists users_role_check`);
  await pgQuery(`alter table users add constraint users_role_check
    check (role in ('CLIENTE','ADMIN','SUPERADMIN','EDITOR','FINANCE','SUPPORT'))`);

  for (const role of ROLE_SEED) {
    await pgQuery(
      `insert into roles (id, name, description, position) values ($1,$2,$3,$4)
       on conflict (id) do update set name = excluded.name,
         description = excluded.description, position = excluded.position`,
      [role.id, role.name, role.description, role.position]
    );
    for (const [resource, actions] of Object.entries(role.permissions)) {
      await pgQuery(
        `insert into role_permissions (role_id, resource, actions) values ($1,$2,$3)
         on conflict (role_id, resource) do update set actions = excluded.actions`,
        [role.id, resource, actions.join(",")]
      );
    }
  }
  await assignInitialSuperadmin();
}

/**
 * admin@fuperfumes.com → superadmin (criterio de aceptación).
 * Solo actúa si la cuenta existe y no tiene ningún rol asignado.
 */
async function assignInitialSuperadmin(): Promise<void> {
  const email = (process.env.ADMIN_EMAIL ?? "admin@fuperfumes.com")
    .trim()
    .toLowerCase();
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ id: string; role: string }>(
      "select id, role from users where email = $1 limit 1",
      [email]
    );
    const user = rows[0];
    if (!user) return;
    const existing = await pgQuery<{ role_id: string }>(
      "select role_id from user_roles where user_id = $1 limit 1",
      [user.id]
    );
    if (existing.length > 0) return;
    await pgQuery(
      `insert into user_roles (user_id, role_id, assigned_by)
       values ($1, 'superadmin', 'seed') on conflict (user_id, role_id) do nothing`,
      [user.id]
    );
    await pgQuery("update users set role = 'SUPERADMIN' where id = $1", [user.id]);
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const { data } = await sb()
      .from("users")
      .select("id, role")
      .eq("email", email)
      .maybeSingle();
    if (!data) return;
    const { data: existing } = await sb()
      .from("user_roles")
      .select("role_id")
      .eq("user_id", data.id)
      .limit(1);
    if (existing && existing.length > 0) return;
    const { error } = await sb().from("user_roles").upsert(
      { user_id: data.id, role_id: "superadmin", assigned_by: "seed" },
      { onConflict: "user_id,role_id" }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({ where: { email } });
  if (!user) return;
  const existing = await db.userRole.findFirst({ where: { userId: user.id } });
  if (existing) return;
  await db.userRole.create({
    data: { userId: user.id, roleId: "superadmin", assignedBy: "seed" },
  });
  await db.user.update({ where: { id: user.id }, data: { role: "SUPERADMIN" } });
}

/* ---------- Consultas ---------- */

/** Matriz completa de roles + permisos (UI superadmin). */
export async function getRoleMatrix(): Promise<RowRole[]> {
  await ensureRbacSeed();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{
      id: string;
      name: string;
      description: string;
      position: number;
      resource: string | null;
      actions: string | null;
    }>(
      `select r.id, r.name, r.description, r.position, rp.resource, rp.actions
       from roles r
       left join role_permissions rp on rp.role_id = r.id
       order by r.position asc`
    );
    return groupRoleRows(rows);
  }

  if (DATA_BACKEND === "supabase") {
    const [rolesRes, permsRes] = await Promise.all([
      sb().from("roles").select("*").order("position", { ascending: true }),
      sb().from("role_permissions").select("role_id, resource, actions"),
    ]);
    if (rolesRes.error) throw new Error(rolesRes.error.message);
    if (permsRes.error) throw new Error(permsRes.error.message);
    const roles = (rolesRes.data ?? []) as Array<{
      id: string;
      name: string;
      description: string;
      position: number;
    }>;
    const perms = (permsRes.data ?? []) as Array<{
      role_id: string;
      resource: string;
      actions: string;
    }>;
    return roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      position: r.position,
      permissions: groupPerms(
        perms.filter((p) => p.role_id === r.id)
      ),
    }));
  }

  const { db } = await import("@/lib/db");
  const roles = await db.role.findMany({
    orderBy: { position: "asc" },
    include: { permissions: true },
  });
  return roles.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    position: r.position,
    permissions: groupPerms(
      r.permissions.map((p) => ({ resource: p.resource, actions: p.actions }))
    ),
  }));
}

function groupPerms(
  rows: { resource: string; actions: string }[]
): PermissionMap {
  const map: PermissionMap = {};
  for (const row of rows) {
    const list = row.actions
      .split(",")
      .map((a) => a.trim())
      .filter((a) => RBAC_ACTIONS.includes(a as RbacAction));
    if (list.length === 0) continue;
    map[row.resource] = [...new Set([...(map[row.resource] ?? []), ...list])];
  }
  return map;
}

function groupRoleRows(
  rows: {
    id: string;
    name: string;
    description: string;
    position: number;
    resource: string | null;
    actions: string | null;
  }[]
): RowRole[] {
  const byId = new Map<string, RowRole>();
  const pending: { role: RowRole; resource: string; actions: string }[] = [];
  for (const r of rows) {
    if (!byId.has(r.id)) {
      byId.set(r.id, {
        id: r.id,
        name: r.name,
        description: r.description,
        position: r.position,
        permissions: {},
      });
    }
    if (r.resource && r.actions) {
      pending.push({ role: byId.get(r.id)!, resource: r.resource, actions: r.actions });
    }
  }
  for (const { role, resource, actions } of pending) {
    const list = actions
      .split(",")
      .map((a) => a.trim())
      .filter((a) => RBAC_ACTIONS.includes(a as RbacAction));
    if (list.length > 0) {
      role.permissions[resource] = [...new Set([...(role.permissions[resource] ?? []), ...list])];
    }
  }
  return [...byId.values()];
}

/** Ids de rol de un usuario (sin herencia ni expansión). */
export async function getUserRoleIds(userId: string): Promise<string[]> {
  await ensureRbacSeed();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ role_id: string }>(
      "select role_id from user_roles where user_id = $1",
      [userId]
    );
    return rows.map((r) => r.role_id);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("user_roles")
      .select("role_id")
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return ((data ?? []) as { role_id: string }[]).map((r) => r.role_id);
  }

  const { db } = await import("@/lib/db");
  const rows = await db.userRole.findMany({ where: { userId } });
  return rows.map((r) => r.roleId);
}

/** Permisos efectivos del usuario (unión de todos sus roles). */
export async function getUserPermissions(
  userId: string
): Promise<PermissionMap> {
  const roleIds = await getUserRoleIds(userId);
  if (roleIds.length === 0) return {};

  if (roleIds.includes("superadmin")) {
    return { ...ALL_PERMISSIONS };
  }

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ resource: string; actions: string }>(
      `select rp.resource, rp.actions
       from user_roles ur
       join role_permissions rp on rp.role_id = ur.role_id
       where ur.user_id = $1`,
      [userId]
    );
    return groupPerms(rows);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("role_permissions")
      .select("resource, actions")
      .in("role_id", roleIds);
    if (error) throw new Error(error.message);
    return groupPerms((data ?? []) as { resource: string; actions: string }[]);
  }

  const { db } = await import("@/lib/db");
  const rows = await db.rolePermission.findMany({
    where: { roleId: { in: roleIds } },
  });
  return groupPerms(
    rows.map((r) => ({ resource: r.resource, actions: r.actions }))
  );
}

/** Usuarios con sus roles (matriz de /admin/usuarios y pestaña clientes). */
export async function listUsersWithRoles(
  limit = 200
): Promise<RowUserWithRoles[]> {
  await ensureRbacSeed();
  const users = await listUsers(limit);

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{
      user_id: string;
      role_id: string;
    }>("select user_id, role_id from user_roles");
    const map = new Map<string, string[]>();
    for (const r of rows) {
      map.set(r.user_id, [...(map.get(r.user_id) ?? []), r.role_id]);
    }
    return users.map((u) => ({ ...u, roles: map.get(u.id) ?? [] }));
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("user_roles")
      .select("user_id, role_id");
    if (error) throw new Error(error.message);
    const map = new Map<string, string[]>();
    for (const r of (data ?? []) as { user_id: string; role_id: string }[]) {
      map.set(r.user_id, [...(map.get(r.user_id) ?? []), r.role_id]);
    }
    return users.map((u) => ({ ...u, roles: map.get(u.id) ?? [] }));
  }

  const { db } = await import("@/lib/db");
  const rows = await db.userRole.findMany();
  const map = new Map<string, string[]>();
  for (const r of rows) {
    map.set(r.userId, [...(map.get(r.userId) ?? []), r.roleId]);
  }
  return users.map((u) => ({ ...u, roles: map.get(u.id) ?? [] }));
}

/* ---------- Mutaciones ---------- */

function primaryRoleColumn(roleIds: string[]): string {
  if (roleIds.length === 0) return "CLIENTE";
  return roleIds[0].toUpperCase();
}

/** Reemplaza los roles de un usuario (asignación + revocación atómica). */
export async function setUserRoles(
  userId: string,
  roleIds: string[],
  assignedBy: string
): Promise<void> {
  await setUserRolesInner(userId, roleIds, assignedBy);
  await invalidateUser(userId); // el rol primario viaja en el snapshot de sesión
}

async function setUserRolesInner(
  userId: string,
  roleIds: string[],
  assignedBy: string
): Promise<void> {
  await ensureRbacSeed();
  const valid = ROLE_SEED.filter((r) => roleIds.includes(r.id)).map((r) => r.id);

  if (DATA_BACKEND === "postgres") {
    await pgQuery("delete from user_roles where user_id = $1", [userId]);
    for (const roleId of valid) {
      await pgQuery(
        `insert into user_roles (user_id, role_id, assigned_by)
         values ($1, $2, $3) on conflict (user_id, role_id) do nothing`,
        [userId, roleId, assignedBy]
      );
    }
    await pgQuery("update users set role = $2 where id = $1", [
      userId,
      primaryRoleColumn(valid),
    ]);
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const { error } = await sb()
      .from("user_roles")
      .delete()
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    if (valid.length > 0) {
      const { error: insErr } = await sb()
        .from("user_roles")
        .insert(
          valid.map((roleId) => ({
            user_id: userId,
            role_id: roleId,
            assigned_by: assignedBy,
          }))
        );
      if (insErr) throw new Error(insErr.message);
    }
    const { error: roleErr } = await sb()
      .from("users")
      .update({ role: primaryRoleColumn(valid) })
      .eq("id", userId);
    if (roleErr) throw new Error(roleErr.message);
    return;
  }

  const { db } = await import("@/lib/db");
  await db.userRole.deleteMany({ where: { userId } });
  for (const roleId of valid) {
    await db.userRole.create({
      data: { userId, roleId, assignedBy },
    });
  }
  await db.user.update({
    where: { id: userId },
    data: { role: primaryRoleColumn(valid) },
  });
}

/** Edita nombre/teléfono de un cliente o miembro del equipo. */
export async function updateUserProfile(
  userId: string,
  patch: { name?: string; phone?: string | null }
): Promise<RowUser | null> {
  return withUserInvalidation(userId, async () => {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.name !== undefined) {
    values.push(patch.name.trim());
    sets.push(`name = $${values.length}`);
  }
  if (patch.phone !== undefined) {
    values.push(patch.phone);
    sets.push(`phone = $${values.length}`);
  }

  if (DATA_BACKEND === "postgres") {
    if (sets.length === 0) return await findUserById(userId);
    values.push(userId);
    const rows = await pgQuery<PGUser>(
      `update users set ${sets.join(", ")} where id = $${values.length} returning *`,
      values
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const update: Record<string, unknown> = {};
    if (patch.name !== undefined) update.name = patch.name.trim();
    if (patch.phone !== undefined) update.phone = patch.phone;
    const { data, error } = await sb()
      .from("users")
      .update(update)
      .eq("id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }

  const { db } = await import("@/lib/db");
  const updated = await db.user.update({
    where: { id: userId },
    data: {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
    },
  });
  return rowFromPrismaUser(updated);
  });
}

/** Elimina un usuario (users:delete — solo superadmin). */
export async function deleteUserById(userId: string): Promise<boolean> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ id: string }>(
      "delete from users where id = $1 returning id",
      [userId]
    );
    return rows.length > 0;
  }

  if (DATA_BACKEND === "supabase") {
    const { error, count } = await sb()
      .from("users")
      .delete()
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return (count ?? 0) > 0;
  }

  const { db } = await import("@/lib/db");
  const existing = await db.user.findUnique({ where: { id: userId } });
  if (!existing) return false;
  await db.userRole.deleteMany({ where: { userId } });
  await db.order.updateMany({ where: { userId }, data: { userId: null } });
  await db.user.delete({ where: { id: userId } });
  await invalidateUser(userId);
  return true;
}

/* =====================================================================
 * PRIVACIDAD · LFPDPPP / GDPR
 * consent (inmutable) · privacy_requests (ARCO) · bloqueo · anonimizado
 * retención · exportación de datos. DDL en caliente para Postgres.
 * ===================================================================== */

export const PRIVACY_NOTICE_VERSION = "1.0";

export type RowPrivacyRequest = {
  id: string;
  userId: string | null;
  userEmail: string | null;
  type: string; // ACCESS | RECTIFY | CANCEL | OPPOSE
  status: string; // PENDING | RESOLVED | REJECTED
  details: unknown;
  resolvedAt: string | null;
  createdAt: string;
};

export type RowConsent = {
  id: string;
  userId: string | null;
  subject: string | null;
  purpose: string; // essential | analytics | marketing | newsletter
  granted: boolean;
  ip: string | null;
  userAgent: string | null;
  version: string;
  createdAt: string;
};

/* ---------- Seed idempotente (una vez por proceso) ---------- */

let privacySeedPromise: Promise<void> | null = null;

export function ensurePrivacySeed(): Promise<void> {
  if (!privacySeedPromise) {
    privacySeedPromise = seedPrivacy().catch((error) => {
      privacySeedPromise = null;
      throw error;
    });
  }
  return privacySeedPromise;
}

async function seedPrivacy(): Promise<void> {
  if (DATA_BACKEND === "postgres") {
    await pgQuery(`alter table users add column if not exists blocked_at timestamptz`);
    await pgQuery(`alter table users add column if not exists blocked_reason text`);
    await pgQuery(`alter table users add column if not exists cancelled_at timestamptz`);
    await pgQuery(`alter table users add column if not exists anonymized_at timestamptz`);
    await pgQuery(`alter table subscribers add column if not exists status text not null default 'CONFIRMED'`);
    await pgQuery(`alter table subscribers add column if not exists confirm_token text`);
    await pgQuery(`alter table subscribers add column if not exists confirmed_at timestamptz`);
    await pgQuery(`create unique index if not exists subscribers_confirm_token_idx on subscribers (confirm_token)`);
    await pgQuery(`
      create table if not exists privacy_requests (
        id         text primary key default gen_random_uuid()::text,
        user_id    text,
        user_email text,
        type       text not null,
        status     text not null default 'RESOLVED',
        details    jsonb,
        resolved_at timestamptz,
        created_at timestamptz not null default now()
      )`);
    await pgQuery(`create index if not exists privacy_requests_status_idx on privacy_requests(status)`);
    await pgQuery(`
      create table if not exists consents (
        id         text primary key default gen_random_uuid()::text,
        user_id    text,
        subject    text,
        purpose    text not null,
        granted    boolean not null,
        ip         text,
        user_agent text,
        version    text not null default '1.0',
        created_at timestamptz not null default now()
      )`);
    await pgQuery(`create index if not exists consents_user_id_idx on consents(user_id)`);
    await pgQuery(`create index if not exists consents_subject_idx on consents(subject)`);
    // Suscriptores previos al doble opt-in: consentimiento implícito.
    await pgQuery(`update subscribers set status = 'CONFIRMED', confirmed_at = coalesce(confirmed_at, created_at) where status is null or status = ''`);
    return;
  }

  if (DATA_BACKEND === "supabase") {
    // Tablas/columnas creadas por supabase/schema.sql (migración manual).
    return;
  }

  // local: Prisma ya tiene el esquema (db push). Suscriptores legado → confirmados.
  const { db } = await import("@/lib/db");
  await db.subscriber.updateMany({
    where: { status: "" },
    data: { status: "CONFIRMED" },
  });
  await db.subscriber.updateMany({
    where: { status: "CONFIRMED", confirmedAt: null },
    data: { confirmedAt: new Date() },
  });
}

/* ---------- Consentimientos (registro inmutable, append-only) ---------- */

export type ConsentInput = {
  userId?: string | null;
  subject?: string | null;
  purpose: string;
  granted: boolean;
  ip?: string | null;
  userAgent?: string | null;
  version?: string;
};

/** Registra un evento de consentimiento NUEVO (nunca actualiza ni borra). */
export async function recordConsent(input: ConsentInput): Promise<void> {
  await ensurePrivacySeed();
  const version = input.version ?? PRIVACY_NOTICE_VERSION;
  const userId = input.userId ?? null;
  const subject = input.subject ?? null;
  const ip = input.ip ?? null;
  const userAgent = input.userAgent ?? null;

  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into consents (user_id, subject, purpose, granted, ip, user_agent, version)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [userId, subject, input.purpose, input.granted, ip, userAgent, version]
    );
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const { error } = await sb().from("consents").insert({
      user_id: userId,
      subject,
      purpose: input.purpose,
      granted: input.granted,
      ip,
      user_agent: userAgent,
      version,
    });
    if (error) throw new Error(error.message);
    return;
  }

  const { db } = await import("@/lib/db");
  await db.consent.create({
    data: {
      userId,
      subject,
      purpose: input.purpose,
      granted: input.granted,
      ip,
      userAgent,
      version,
    },
  });
}

/** Último consentimiento vigente por propósito para un usuario. */
export async function getLatestConsents(
  userId: string
): Promise<RowConsent[]> {
  await ensurePrivacySeed();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{
      id: string;
      user_id: string | null;
      subject: string | null;
      purpose: string;
      granted: boolean;
      ip: string | null;
      user_agent: string | null;
      version: string;
      created_at: Date | string;
    }>(
      `select distinct on (purpose) id, user_id, subject, purpose, granted, ip, user_agent, version, created_at
       from consents where user_id = $1 order by purpose, created_at desc`,
      [userId]
    );
    return rows.map(pgConsent);
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("consents")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return latestByPurpose(
      ((data ?? []) as Array<Record<string, unknown>>).map(pgConsentLoose)
    );
  }

  const { db } = await import("@/lib/db");
  const rows = await db.consent.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return latestByPurpose(rows.map(prismaConsent));
}

function pgConsent(r: {
  id: string;
  user_id: string | null;
  subject: string | null;
  purpose: string;
  granted: boolean;
  ip: string | null;
  user_agent: string | null;
  version: string;
  created_at: Date | string;
}): RowConsent {
  return {
    id: r.id,
    userId: r.user_id,
    subject: r.subject,
    purpose: r.purpose,
    granted: r.granted,
    ip: r.ip,
    userAgent: r.user_agent,
    version: r.version,
    createdAt: iso(r.created_at),
  };
}

function pgConsentLoose(r: Record<string, unknown>): RowConsent {
  return {
    id: String(r.id),
    userId: (r.user_id as string | null) ?? null,
    subject: (r.subject as string | null) ?? null,
    purpose: String(r.purpose),
    granted: Boolean(r.granted),
    ip: (r.ip as string | null) ?? null,
    userAgent: (r.user_agent as string | null) ?? null,
    version: String(r.version ?? "1.0"),
    createdAt: String(r.created_at),
  };
}

function prismaConsent(r: {
  id: string;
  userId: string | null;
  subject: string | null;
  purpose: string;
  granted: boolean;
  ip: string | null;
  userAgent: string | null;
  version: string;
  createdAt: Date;
}): RowConsent {
  return {
    id: r.id,
    userId: r.userId,
    subject: r.subject,
    purpose: r.purpose,
    granted: r.granted,
    ip: r.ip,
    userAgent: r.userAgent,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
  };
}

function latestByPurpose(rows: RowConsent[]): RowConsent[] {
  const map = new Map<string, RowConsent>();
  for (const r of rows) {
    if (!map.has(r.purpose)) map.set(r.purpose, r);
  }
  return [...map.values()];
}

/* ---------- Solicitudes ARCO (privacy_requests) ---------- */

export type PrivacyRequestInput = {
  userId?: string | null;
  userEmail?: string | null;
  type: "ACCESS" | "RECTIFY" | "CANCEL" | "OPPOSE";
  status?: "PENDING" | "RESOLVED" | "REJECTED";
  details?: unknown;
  resolved?: boolean;
};

export async function createPrivacyRequest(
  input: PrivacyRequestInput
): Promise<RowPrivacyRequest> {
  await ensurePrivacySeed();
  const status = input.status ?? "RESOLVED";
  const resolvedAt = input.resolved === false ? null : new Date().toISOString();
  const detailsJson =
    input.details === undefined || input.details === null
      ? null
      : JSON.stringify(input.details);
  const id = randomBytes(12).toString("hex");

  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into privacy_requests (id, user_id, user_email, type, status, details, resolved_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [id, input.userId ?? null, input.userEmail ?? null, input.type, status, detailsJson, resolvedAt]
    );
  } else if (DATA_BACKEND === "supabase") {
    const { error } = await sb().from("privacy_requests").insert({
      id,
      user_id: input.userId ?? null,
      user_email: input.userEmail ?? null,
      type: input.type,
      status,
      details: input.details ?? null,
      resolved_at: resolvedAt,
    });
    if (error) throw new Error(error.message);
  } else {
    const { db } = await import("@/lib/db");
    await db.privacyRequest.create({
      data: {
        id,
        userId: input.userId ?? null,
        userEmail: input.userEmail ?? null,
        type: input.type,
        status,
        details: detailsJson,
        resolvedAt: resolvedAt ? new Date(resolvedAt) : null,
      },
    });
  }

  return {
    id,
    userId: input.userId ?? null,
    userEmail: input.userEmail ?? null,
    type: input.type,
    status,
    details: input.details ?? null,
    resolvedAt,
    createdAt: new Date().toISOString(),
  };
}

export async function listPrivacyRequests(filters?: {
  status?: string;
  limit?: number;
}): Promise<RowPrivacyRequest[]> {
  await ensurePrivacySeed();
  const limit = Math.min(filters?.limit ?? 100, 300);

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{
      id: string;
      user_id: string | null;
      user_email: string | null;
      type: string;
      status: string;
      details: unknown;
      resolved_at: Date | string | null;
      created_at: Date | string;
    }>(
      `select * from privacy_requests
       ${filters?.status ? "where status = $1" : ""}
       order by created_at desc limit ${limit}`,
      filters?.status ? [filters.status] : []
    );
    return rows.map(pgPrivacyRequest);
  }

  if (DATA_BACKEND === "supabase") {
    let q = sb()
      .from("privacy_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (filters?.status) q = q.eq("status", filters.status);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<Record<string, unknown>>).map(
      pgPrivacyRequestLoose
    );
  }

  const { db } = await import("@/lib/db");
  const rows = await db.privacyRequest.findMany({
    where: filters?.status ? { status: filters.status } : undefined,
    orderBy: { createdAt: "desc" },
    take: limit,
  });
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    userEmail: r.userEmail,
    type: r.type,
    status: r.status,
    details: r.details ? JSON.parse(r.details) : null,
    resolvedAt: r.resolvedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

function pgPrivacyRequest(r: {
  id: string;
  user_id: string | null;
  user_email: string | null;
  type: string;
  status: string;
  details: unknown;
  resolved_at: Date | string | null;
  created_at: Date | string;
}): RowPrivacyRequest {
  return {
    id: r.id,
    userId: r.user_id,
    userEmail: r.user_email,
    type: r.type,
    status: r.status,
    details: r.details,
    resolvedAt: isoNullable(r.resolved_at),
    createdAt: iso(r.created_at),
  };
}

function pgPrivacyRequestLoose(r: Record<string, unknown>): RowPrivacyRequest {
  return {
    id: String(r.id),
    userId: (r.user_id as string | null) ?? null,
    userEmail: (r.user_email as string | null) ?? null,
    type: String(r.type),
    status: String(r.status),
    details: r.details ?? null,
    resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
    createdAt: String(r.created_at),
  };
}

/* ---------- Acceso (exportación de datos personales en JSON) ---------- */

export async function exportUserData(userId: string): Promise<unknown> {
  const user = await findUserById(userId);
  if (!user) return null;

  const [orders, consents, requests, subscribers] = await Promise.all([
    listOrdersByUser(userId),
    getLatestConsents(userId),
    listAllPrivacyRequestsForEmail(user.email),
    findSubscriberByEmail(user.email),
  ]);

  return {
    generado: new Date().toISOString(),
    avisoVersion: PRIVACY_NOTICE_VERSION,
    titular: {
      id: user.id,
      nombre: user.name,
      email: user.email,
      telefono: user.phone,
      alta: user.createdAt,
      estadoCuenta: user.cancelledAt
        ? { cancelada: true, fecha: user.cancelledAt }
        : { cancelada: false },
    },
    pedidos: orders.map((o) => ({
      referencia: o.reference,
      fecha: o.createdAt,
      items: o.items,
      total: o.total,
      estado: o.status,
      formaPago: o.paymentMethod,
      pagoConfirmado: o.paymentConfirmed,
    })),
    consentimientos: consents.map((c) => ({
      proposito: c.purpose,
      otorgado: c.granted,
      fecha: c.createdAt,
      ip: c.ip,
      version: c.version,
    })),
    solicitudesPrivacidad: requests.map((r) => ({
      tipo: r.type,
      estado: r.status,
      creada: r.createdAt,
      resuelta: r.resolvedAt,
    })),
    suscripcion: subscribers
      ? {
          email: subscribers.email,
          estado: subscribers.status,
          confirmada: subscribers.confirmedAt,
        }
      : null,
    nota:
      "Exportación de datos personales conforme a LFPDPPP (derecho de acceso) y GDPR Art. 15.",
  };
}

async function listAllPrivacyRequestsForEmail(
  email: string
): Promise<RowPrivacyRequest[]> {
  const all = await listPrivacyRequests({ limit: 300 });
  return all.filter((r) => r.userEmail === email.toLowerCase());
}

async function findSubscriberByEmail(
  email: string
): Promise<RowSubscriber | null> {
  const subs = await listSubscribers();
  return subs.find((s) => s.email === email.toLowerCase()) ?? null;
}

/* ---------- Rectificación · Cancelación · Bloqueo · Olvido ---------- */

/** Rectificación ARCO: actualiza datos personales del titular. */
export async function rectifyUserData(
  userId: string,
  patch: { name?: string; phone?: string | null; email?: string }
): Promise<RowUser | null> {
  const normalized = patch.email?.trim().toLowerCase();
  if (DATA_BACKEND === "postgres") {
    const sets: string[] = [];
    const params: unknown[] = [userId];
    if (patch.name !== undefined) {
      params.push(patch.name.trim());
      sets.push(`name = $${params.length}`);
    }
    if (patch.phone !== undefined) {
      params.push(patch.phone);
      sets.push(`phone = $${params.length}`);
    }
    if (normalized) {
      params.push(normalized);
      sets.push(`email = $${params.length}`);
    }
    if (sets.length === 0) return await findUserById(userId);
    const rows = await pgQuery<PGUser>(
      `update users set ${sets.join(", ")} where id = $1 returning *`,
      params
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const update: Record<string, unknown> = {};
    if (patch.name !== undefined) update.name = patch.name.trim();
    if (patch.phone !== undefined) update.phone = patch.phone;
    if (normalized) update.email = normalized;
    const { data, error } = await sb()
      .from("users")
      .update(update)
      .eq("id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }

  const { db } = await import("@/lib/db");
  const updated = await db.user.update({
    where: { id: userId },
    data: {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
      ...(normalized ? { email: normalized } : {}),
    },
  });
  return rowFromPrismaUser(updated);
}

/** Cancelación ARCO (soft delete): 90 días para retractarse, luego anonimizado. */
/** Cancela la cuenta (baja ARCO, soft delete con gracia de 90 días). */
export async function cancelUserAccount(userId: string): Promise<RowUser | null> {
  return withUserInvalidation(userId, async () => {
  const when = new Date().toISOString();
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGUser>(
      "update users set cancelled_at = $2 where id = $1 returning *",
      [userId, when]
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }
  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .update({ cancelled_at: when })
      .eq("id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }
  const { db } = await import("@/lib/db");
  const updated = await db.user.update({
    where: { id: userId },
    data: { cancelledAt: new Date() },
  });
  return rowFromPrismaUser(updated);
  });
}

/** Reactivación dentro de los 90 días de gracia. */
export async function reactivateUserAccount(
  userId: string
): Promise<RowUser | null> {
  return withUserInvalidation(userId, async () => {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGUser>(
      "update users set cancelled_at = null where id = $1 returning *",
      [userId]
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }
  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .update({ cancelled_at: null })
      .eq("id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }
  const { db } = await import("@/lib/db");
  const updated = await db.user.update({
    where: { id: userId },
    data: { cancelledAt: null },
  });
  return rowFromPrismaUser(updated);
  });
}

/* ---------- Bloqueo de usuarios problemáticos ---------- */

export async function blockUser(
  userId: string,
  reason: string
): Promise<RowUser | null> {
  return withUserInvalidation(userId, async () => {
  const when = new Date().toISOString();
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGUser>(
      "update users set blocked_at = $2, blocked_reason = $3 where id = $1 returning *",
      [userId, when, reason]
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }
  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .update({ blocked_at: when, blocked_reason: reason })
      .eq("id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }
  const { db } = await import("@/lib/db");
  const updated = await db.user.update({
    where: { id: userId },
    data: { blockedAt: new Date(), blockedReason: reason },
  });
  return rowFromPrismaUser(updated);
  });
}

export async function unblockUser(userId: string): Promise<RowUser | null> {
  return withUserInvalidation(userId, async () => {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<PGUser>(
      "update users set blocked_at = null, blocked_reason = null where id = $1 returning *",
      [userId]
    );
    return rows[0] ? pgUser(rows[0]) : null;
  }
  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .update({ blocked_at: null, blocked_reason: null })
      .eq("id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? sbUser(data as SBUser) : null;
  }
  const { db } = await import("@/lib/db");
  const updated = await db.user.update({
    where: { id: userId },
    data: { blockedAt: null, blockedReason: null },
  });
  return rowFromPrismaUser(updated);
  });
}

/* ---------- Derecho al olvido (anonimización) ---------- */

/**
 * Anonimiza al titular: PII → nulos/placeholder. Conserva pedidos
 * (referencia e importes, PII eliminada) para analytics agregado y la
 * trazabilidad fiscal. Revoca roles, 2FA y accesos.
 */
export async function anonymizeUser(
  userId: string,
  reason: string
): Promise<boolean> {
  return withUserInvalidation(userId, async () => {
  const user = await findUserById(userId);
  if (!user) return false;
  const when = new Date().toISOString();
  const anonEmail = `anon-${user.id}@olvidado.local`;

  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `update users set name = 'Titular eliminado', email = $2, phone = null,
         password_hash = $3, totp_secret = null, totp_enabled = false,
         cancelled_at = coalesce(cancelled_at, $4), anonymized_at = $4
       where id = $1`,
      [userId, anonEmail, randomBytes(32).toString("hex"), when]
    );
    await pgQuery("delete from user_roles where user_id = $1", [userId]);
    await pgQuery(
      "update orders set customer = 'Titular eliminado', phone = '—', email = null where user_id = $1",
      [userId]
    );
    await pgQuery("delete from subscribers where email = $1", [user.email]);
    await pgQuery("update consents set subject = null where user_id = $1", [userId]);
    await pgQuery(
      "update audit_logs set user_email = $2 where user_id = $1 and user_email = $3",
      [userId, anonEmail, user.email]
    );
    return true;
  }

  if (DATA_BACKEND === "supabase") {
    const client = sb();
    const { error } = await client
      .from("users")
      .update({
        name: "Titular eliminado",
        email: anonEmail,
        phone: null,
        password_hash: randomBytes(32).toString("hex"),
        totp_secret: null,
        totp_enabled: false,
        cancelled_at: user.cancelledAt ?? when,
        anonymized_at: when,
      })
      .eq("id", userId);
    if (error) throw new Error(error.message);
    await client.from("user_roles").delete().eq("user_id", userId);
    await client
      .from("orders")
      .update({ customer: "Titular eliminado", phone: "—", email: null })
      .eq("user_id", userId);
    await client.from("subscribers").delete().eq("email", user.email);
    await client.from("consents").update({ subject: null }).eq("user_id", userId);
    return true;
  }

  const { db } = await import("@/lib/db");
  await db.user.update({
    where: { id: userId },
    data: {
      name: "Titular eliminado",
      email: anonEmail,
      phone: null,
      passwordHash: randomBytes(32).toString("hex"),
      totpSecret: null,
      totpEnabled: false,
      cancelledAt: user.cancelledAt ? new Date(user.cancelledAt) : new Date(),
      anonymizedAt: new Date(),
    },
  });
  await db.userRole.deleteMany({ where: { userId } });
  await db.order.updateMany({
    where: { userId },
    data: { customer: "Titular eliminado", phone: "—", email: null },
  });
  await db.subscriber.deleteMany({ where: { email: user.email } });
  await db.consent.updateMany({ where: { userId }, data: { subject: null } });
  return true;
  });
}

/* ---------- Retención de datos (política y purga) ---------- */

export type RetentionReport = {
  ranAt: string;
  auditLogsDeleted: number;
  revokedTokensDeleted: number;
  ordersDeleted: number;
  usersAnonymized: string[];
  subscribersRePermission: string[];
  policy: {
    orders: string;
    auditLogs: string;
    sessions: string;
    newsletter: string;
    cancelledUsers: string;
  };
};

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * Purga de datos expirados según la política de retención:
 *  · Pedidos: 7 años (obligación fiscal México) → se eliminan después.
 *  · Audit logs: 2 años.
 *  · Sesiones revocadas: se borran al expirar (TTL cookie 7 días).
 *  · Suscriptores sin confirmación/actividad > 24 meses → re-permisionar.
 *  · Cuentas canceladas > 90 días → anonimización definitiva.
 */
export async function purgeExpiredData(): Promise<RetentionReport> {
  await ensurePrivacySeed();
  const now = Date.now();
  const report: RetentionReport = {
    ranAt: new Date(now).toISOString(),
    auditLogsDeleted: 0,
    revokedTokensDeleted: 0,
    ordersDeleted: 0,
    usersAnonymized: [],
    subscribersRePermission: [],
    policy: {
      orders: "7 años (obligación fiscal México)",
      auditLogs: "2 años",
      sessions: "30 días (revoked_tokens expirados + TTL cookie 7 días)",
      newsletter: "24 meses sin confirmación/actividad → re-permission",
      cancelledUsers: "90 días tras cancelación ARCO → anonimización",
    },
  };

  const auditCutoff = new Date(now - 2 * YEAR_MS).toISOString();
  const ordersCutoff = new Date(now - 7 * YEAR_MS).toISOString();
  const newsletterCutoff = new Date(now - 2 * YEAR_MS).toISOString();
  const cancelCutoff = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString();

  if (DATA_BACKEND === "postgres") {
    const a = await pgQuery<{ id: string }>(
      "delete from audit_logs where created_at < $1 returning id",
      [auditCutoff]
    );
    report.auditLogsDeleted = a.length;

    const t = await pgQuery<{ sid: string }>(
      "delete from revoked_tokens where expires_at < now() returning sid",
      []
    );
    report.revokedTokensDeleted = t.length;

    const o = await pgQuery<{ reference: string }>(
      "delete from orders where created_at < $1 returning reference",
      [ordersCutoff]
    );
    report.ordersDeleted = o.length;

    // Suscriptores pendientes/re-permisionar sin actividad > 24 meses
    const subs = await pgQuery<{ id: string; email: string }>(
      `update subscribers set status = 'RE_PERMISSION', confirm_token = null
       where status = 'CONFIRMED' and coalesce(confirmed_at, created_at) < $1
       returning id, email`,
      [newsletterCutoff]
    );
    report.subscribersRePermission = subs.map((s) => s.email);

    // Suscripciones pendientes sin confirmar > 30 días → fuera
    await pgQuery(
      `delete from subscribers where status = 'PENDING' and created_at < $1`,
      [new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString()]
    );
  } else if (DATA_BACKEND === "supabase") {
    // vía REST service_role (mismas reglas)
    const client = sb();
    const { count } = await client
      .from("audit_logs")
      .delete()
      .lt("created_at", auditCutoff);
    report.auditLogsDeleted = count ?? 0;
    const { count: t } = await client
      .from("revoked_tokens")
      .delete()
      .lt("expires_at", new Date().toISOString());
    report.revokedTokensDeleted = t ?? 0;
    const { count: o } = await client
      .from("orders")
      .delete()
      .lt("created_at", ordersCutoff);
    report.ordersDeleted = o ?? 0;
    const { data: subs } = await client
      .from("subscribers")
      .select("email")
      .eq("status", "CONFIRMED")
      .lt("confirmed_at", newsletterCutoff);
    report.subscribersRePermission = ((subs ?? []) as { email: string }[]).map(
      (s) => s.email
    );
    if (report.subscribersRePermission.length > 0) {
      await client
        .from("subscribers")
        .update({ status: "RE_PERMISSION", confirm_token: null })
        .eq("status", "CONFIRMED")
        .lt("confirmed_at", newsletterCutoff);
    }
    await client
      .from("subscribers")
      .delete()
      .eq("status", "PENDING")
      .lt("created_at", new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString());
  } else {
    const { db } = await import("@/lib/db");
    const a = await db.auditLog.deleteMany({
      where: { createdAt: { lt: new Date(auditCutoff) } },
    });
    report.auditLogsDeleted = a.count;

    const t = await db.revokedToken.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    report.revokedTokensDeleted = t.count;

    const o = await db.order.deleteMany({
      where: { createdAt: { lt: new Date(ordersCutoff) } },
    });
    report.ordersDeleted = o.count;

    const stale = await db.subscriber.findMany({
      where: {
        status: "CONFIRMED",
        OR: [
          { confirmedAt: { lt: new Date(newsletterCutoff) } },
          { confirmedAt: null, createdAt: { lt: new Date(newsletterCutoff) } },
        ],
      },
      select: { id: true, email: true },
    });
    report.subscribersRePermission = stale.map((s) => s.email);
    if (stale.length > 0) {
      await db.subscriber.updateMany({
        where: { id: { in: stale.map((s) => s.id) } },
        data: { status: "RE_PERMISSION", confirmToken: null },
      });
    }

    await db.subscriber.deleteMany({
      where: {
        status: "PENDING",
        createdAt: { lt: new Date(now - 30 * 24 * 60 * 60 * 1000) },
      },
    });
  }

  // Cuentas canceladas hace > 90 días → derecho al olvido definitivo
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ id: string; email: string }>(
      "select id, email from users where cancelled_at < $1 and anonymized_at is null",
      [cancelCutoff]
    );
    for (const r of rows) {
      if (await anonymizeUser(r.id, "retencion-90d")) {
        report.usersAnonymized.push(r.email);
      }
    }
  } else if (DATA_BACKEND === "supabase") {
    const { data } = await sb()
      .from("users")
      .select("id, email")
      .lt("cancelled_at", cancelCutoff);
    for (const r of ((data ?? []) as { id: string; email: string }[])) {
      if (await anonymizeUser(r.id, "retencion-90d")) {
        report.usersAnonymized.push(r.email);
      }
    }
  } else {
    const { db } = await import("@/lib/db");
    const rows = await db.user.findMany({
      where: {
        cancelledAt: { lt: new Date(cancelCutoff) },
        anonymizedAt: null,
      },
      select: { id: true, email: true },
    });
    for (const r of rows) {
      if (await anonymizeUser(r.id, "retencion-90d")) {
        report.usersAnonymized.push(r.email);
      }
    }
  }

  return report;
}

/** Resuelve (o rechaza) una solicitud ARCO desde el panel. */
export async function resolvePrivacyRequestById(
  id: string,
  status: "RESOLVED" | "REJECTED"
): Promise<RowPrivacyRequest | null> {
  await ensurePrivacySeed();
  const when = new Date().toISOString();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{
      id: string;
      user_id: string | null;
      user_email: string | null;
      type: string;
      status: string;
      details: unknown;
      resolved_at: Date | string | null;
      created_at: Date | string;
    }>(
      "update privacy_requests set status = $2, resolved_at = $3 where id = $1 returning *",
      [id, status, when]
    );
    return rows[0] ? pgPrivacyRequest(rows[0]) : null;
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("privacy_requests")
      .update({ status, resolved_at: when })
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? pgPrivacyRequestLoose(data as Record<string, unknown>) : null;
  }

  const { db } = await import("@/lib/db");
  const updated = await db.privacyRequest.update({
    where: { id },
    data: { status, resolvedAt: new Date() },
  });
  return {
    id: updated.id,
    userId: updated.userId,
    userEmail: updated.userEmail,
    type: updated.type,
    status: updated.status,
    details: updated.details ? JSON.parse(updated.details) : null,
    resolvedAt: updated.resolvedAt?.toISOString() ?? null,
    createdAt: updated.createdAt.toISOString(),
  };
}

/** Suscripciones PENDING con su token (panel admin: envío manual del enlace). */
export async function listPendingConfirmations(): Promise<
  { id: string; name: string; email: string; confirmToken: string; createdAt: string }[]
> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{
      id: string;
      name: string;
      email: string;
      confirm_token: string | null;
      created_at: Date | string;
    }>(
      "select id, name, email, confirm_token, created_at from subscribers where status = 'PENDING' order by created_at desc limit 60"
    );
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      confirmToken: s.confirm_token ?? "",
      createdAt: iso(s.created_at),
    }));
  }

  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("subscribers")
      .select("id, name, email, confirm_token, created_at")
      .eq("status", "PENDING")
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return ((data ?? []) as Array<Record<string, unknown>>).map((s) => ({
      id: String(s.id),
      name: String(s.name),
      email: String(s.email),
      confirmToken: String(s.confirm_token ?? ""),
      createdAt: String(s.created_at),
    }));
  }

  const { db } = await import("@/lib/db");
  const rows = await db.subscriber.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: { id: true, name: true, email: true, confirmToken: true, createdAt: true },
  });
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    email: s.email,
    confirmToken: s.confirmToken ?? "",
    createdAt: s.createdAt.toISOString(),
  }));
}

/* =====================================================================
 * ANALYTICS — eventos custom del funnel (escalabilidad)
 *  add_to_cart · checkout_start · checkout_complete · newsletter_signup
 *  search · product_view
 * Se almacenan en analytics_events (dual-backend) y se reenvían a
 * GA4 Measurement Protocol / Mixpanel si hay credenciales (ver
 * analytics-server.ts). Nada de cookies de terceros: first-party.
 * ===================================================================== */

export type AnalyticsEventInput = {
  name: string;
  props?: Record<string, unknown>;
  sessionId?: string;
  userId?: string | null;
  path?: string;
  referrer?: string;
  userAgent?: string;
};

export async function trackAnalyticsEvent(input: AnalyticsEventInput): Promise<void> {
  const props = JSON.stringify(input.props ?? {});
  const sessionId = (input.sessionId ?? "").slice(0, 64);
  const path = (input.path ?? "").slice(0, 200);
  const referrer = (input.referrer ?? "").slice(0, 200);
  const userAgent = (input.userAgent ?? "").slice(0, 250);

  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `insert into analytics_events (name, props, session_id, user_id, path, referrer, user_agent)
       values ($1, $2::jsonb, $3, $4, $5, $6, $7)`,
      [input.name, props, sessionId, input.userId ?? null, path, referrer, userAgent]
    );
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const { error } = await sb()
      .from("analytics_events")
      .insert({
        name: input.name,
        props: JSON.parse(props) as object,
        session_id: sessionId,
        user_id: input.userId ?? null,
        path,
        referrer,
        user_agent: userAgent,
      });
    if (error) throw new Error(error.message);
    return;
  }

  const { db } = await import("@/lib/db");
  await db.analyticsEvent.create({
    data: {
      name: input.name,
      props,
      sessionId,
      userId: input.userId ?? null,
      path,
      referrer,
      userAgent,
    },
  });
}

/** Marca el correo como verificado (welcome → confirmación). */
export async function markUserEmailVerified(userId: string): Promise<boolean> {
  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ id: string }>(
      `update users set email_verified_at = now() where id = $1 returning id`,
      [userId]
    );
    await invalidateUser(userId);
    return rows.length > 0;
  }
  if (DATA_BACKEND === "supabase") {
    const { data, error } = await sb()
      .from("users")
      .update({ email_verified_at: new Date().toISOString() })
      .eq("id", userId)
      .select("id");
    if (error) throw new Error(error.message);
    await invalidateUser(userId);
    return ((data ?? []) as unknown[]).length > 0;
  }
  const { db } = await import("@/lib/db");
  const row = await db.user.update({
    where: { id: userId },
    data: { emailVerifiedAt: new Date() },
  }).catch(() => null);
  await invalidateUser(userId);
  return Boolean(row);
}

/**
 * Baja de boletín: mueve al suscriptor a RE_PERMISSION (deja de recibir
 * marketing hasta un nuevo consentimiento). El consentimiento negado se
 * registra en `consents` (log inmutable) desde /api/e/unsub.
 */
export async function markSubscriberUnsubscribed(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();

  if (DATA_BACKEND === "postgres") {
    await pgQuery(
      `update subscribers set status = 'RE_PERMISSION', confirmed_at = null
       where email = $1`,
      [normalized]
    );
    return;
  }

  if (DATA_BACKEND === "supabase") {
    const { error } = await sb()
      .from("subscribers")
      .update({ status: "RE_PERMISSION", confirmed_at: null })
      .eq("email", normalized);
    if (error) throw new Error(error.message);
    return;
  }

  const { db } = await import("@/lib/db");
  await db.subscriber.updateMany({
    where: { email: normalized },
    data: { status: "RE_PERMISSION", confirmedAt: null },
  });
}

/** ¿Puede recibir marketing? CONFIRMADO + último consentimiento vigente. */
export async function canReceiveMarketing(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ granted: boolean }>(
      `select granted from consents
        where subject = $1 and purpose = 'newsletter'
        order by created_at desc limit 1`,
      [normalized]
    );
    if (rows[0]) return rows[0].granted;
    // sin consents: fallback al estado del suscriptor
    const subs = await pgQuery<{ status: string }>(
      `select status from subscribers where email = $1 limit 1`,
      [normalized]
    );
    return subs[0]?.status === "CONFIRMED";
  }

  if (DATA_BACKEND === "supabase") {
    const sbc = sb();
    const { data } = await sbc
      .from("consents")
      .select("granted")
      .eq("subject", normalized)
      .eq("purpose", "newsletter")
      .order("created_at", { ascending: false })
      .limit(1);
    if (data && data.length > 0) return Boolean((data[0] as { granted: boolean }).granted);
    const { data: sub } = await sbc
      .from("subscribers")
      .select("status")
      .eq("email", normalized)
      .maybeSingle();
    return ((sub as { status?: string } | null)?.status ?? "") === "CONFIRMED";
  }

  const { db } = await import("@/lib/db");
  const consent = await db.consent.findFirst({
    where: { subject: normalized, purpose: "newsletter" },
    orderBy: { createdAt: "desc" },
  });
  if (consent) return consent.granted;
  const sub = await db.subscriber.findUnique({ where: { email: normalized } });
  return sub?.status === "CONFIRMED";
}

/** Agregado rápido para el panel admin (conteo por evento, últimos 7 días). */
export async function countAnalyticsEvents(days = 7): Promise<Record<string, number>> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  if (DATA_BACKEND === "postgres") {
    const rows = await pgQuery<{ name: string; n: string }>(
      `select name, count(*)::text as n from analytics_events
       where created_at >= $1 group by name`,
      [since]
    );
    return Object.fromEntries(rows.map((r) => [r.name, Number(r.n)]));
  }

  if (DATA_BACKEND === "supabase") {
    const { count, error } = await sb()
      .from("analytics_events")
      .select("name", { count: "exact", head: true })
      .gte("created_at", since);
    if (error) throw new Error(error.message);
    // head+exact solo da total: para el panel basta el total agregado
    return { _total: count ?? 0 };
  }

  const { db } = await import("@/lib/db");
  const rows = await db.analyticsEvent.groupBy({
    by: ["name"],
    _count: { name: true },
    where: { createdAt: { gte: new Date(since) } },
  });
  return Object.fromEntries(rows.map((r) => [r.name, r._count.name]));
}
