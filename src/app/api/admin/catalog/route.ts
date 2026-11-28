import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildSku,
  createCatalogProduct,
  deleteCatalogProduct,
  getCategoryTree,
  listAdminCatalog,
  updateCatalogProduct,
} from "@/lib/catalog";
import { requirePermission, canEditPrices } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/catalog — CRUD de la ficha de producto normalizada.
 * RBAC recurso `products`:
 *   GET    → products:read
 *   POST   → products:create   (producto con variantes y notas anidadas)
 *   PATCH  → products:update   (campos + flags desde la lista)
 *   DELETE → products:delete
 * Cada mutación queda en audit_logs.
 */

/* ---------- Schemas ---------- */

const variantSchema = z.object({
  sizeMl: z.number().int().min(2).max(1000),
  price: z.number().int().min(1).max(100000),
  oldPrice: z.number().int().min(1).max(100000).nullable().optional(),
  stock: z.number().int().min(0).max(9999).default(0),
  sku: z.string().trim().max(40).optional(),
  barcode: z.string().trim().max(40).nullable().optional(),
  isDefault: z.boolean().optional(),
});

const noteSchema = z.object({
  noteType: z.enum(["salida", "corazon", "fondo"]),
  ingredient: z.string().trim().min(1).max(80),
  sortOrder: z.number().int().min(0).max(99).optional(),
});

const createSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug inválido (minúsculas-con-guiones)")
    .max(80),
  sku: z.string().trim().max(40).optional(),
  name: z.string().trim().min(2).max(80),
  subtitle: z.string().trim().max(120).default(""),
  brand: z.string().trim().max(60).default("F&U Perfumes"),
  description: z.string().trim().min(10).max(4000),
  categoryId: z.string().min(4).max(64),
  family: z.enum([
    "CITRICO", "FLORAL", "ORIENTAL", "AMADERADO",
    "ACUATICO", "GOURMAND", "CUERO", "MINERAL", "KIT",
  ]),
  format: z.enum(["PERFUME", "ELIXIR", "MIST", "KIT"]),
  duration: z.string().trim().max(40).optional(),
  projection: z.string().trim().max(40).optional(),
  isActive: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  isNew: z.boolean().default(false),
  variants: z.array(variantSchema).min(1, "Al menos una variante"),
  notes: z.array(noteSchema).max(30).default([]),
});

const patchSchema = z.object({
  id: z.string().min(4).max(64),
  name: z.string().trim().min(2).max(80).optional(),
  subtitle: z.string().trim().max(120).optional(),
  brand: z.string().trim().max(60).optional(),
  description: z.string().trim().min(10).max(4000).optional(),
  categoryId: z.string().min(4).max(64).optional(),
  family: z
    .enum([
      "CITRICO", "FLORAL", "ORIENTAL", "AMADERADO",
      "ACUATICO", "GOURMAND", "CUERO", "MINERAL", "KIT",
    ])
    .optional(),
  format: z.enum(["PERFUME", "ELIXIR", "MIST", "KIT"]).optional(),
  duration: z.string().trim().max(40).optional(),
  projection: z.string().trim().max(40).optional(),
  isActive: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isNew: z.boolean().optional(),
});

const deleteSchema = z.object({ id: z.string().min(4).max(64) });

/* ---------- GET: lista con variantes + stats ---------- */

export async function GET(req: NextRequest) {
  const guard = await requirePermission("products", "read")(req);
  if (guard.response) return guard.response;
  try {
    const { searchParams } = new URL(req.url);
    const products = await listAdminCatalog({
      q: searchParams.get("q") ?? undefined,
      categorySlug: searchParams.get("categoria") ?? undefined,
      family: searchParams.get("familia") ?? undefined,
      format: searchParams.get("formato") ?? undefined,
      lowStock: searchParams.get("stockBajo") === "1",
      includeInactive: true,
    });
    const categories = await getCategoryTree();
    return NextResponse.json({ ok: true, products, categories });
  } catch (error) {
    console.error("GET /api/admin/catalog error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el catálogo" },
      { status: 500 }
    );
  }
}

/* ---------- POST: crear producto completo ---------- */

export async function POST(req: NextRequest) {
  const guard = await requirePermission("products", "create")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, createSchema);
    if (!parsed.ok) return parsed.response;
    const d = parsed.data;
    /* AUDITORÍA B8/H4 — field-level RBAC: un editor (sin canEditPrices)
     * no puede asignar precios al crear variantes: quedan en 0 (pendiente
     * de revisión por superadmin/admin/finance), igual que /products. */
    const priceAllowed = canEditPrices(guard.roles);
    if (d.sku) {
      const dup = await dbCheckSku(d.sku);
      if (dup) {
        return NextResponse.json(
          { error: `El SKU ${d.sku} ya existe` },
          { status: 400 }
        );
      }
    }
    const product = await createCatalogProduct({
      ...d,
      sku: d.sku ?? buildSku(d.slug, Math.max(...d.variants.map((v) => v.sizeMl))),
      variants: d.variants.map((v) => ({
        ...v,
        price: priceAllowed ? v.price : 0,
        oldPrice: priceAllowed ? (v.oldPrice ?? null) : null,
      })),
    });
    await audit({
      action: "admin.catalog_product_created",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: product.slug,
      req,
      details: { variantes: d.variants.length, notas: d.notes.length },
    });
    return NextResponse.json({ ok: true, product });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes("Unique constraint")) {
      return NextResponse.json(
        { error: "Ya existe un producto con ese slug o SKU" },
        { status: 400 }
      );
    }
    console.error("POST /api/admin/catalog error:", error);
    return NextResponse.json(
      { error: "No se pudo crear el producto" },
      { status: 500 }
    );
  }
}

/* ---------- PATCH: actualizar campos / flags ---------- */

export async function PATCH(req: NextRequest) {
  const guard = await requirePermission("products", "update")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    const { id, ...patch } = parsed.data;
    const product = await updateCatalogProduct(id, patch);
    if (!product) {
      return NextResponse.json(
        { error: "No encontramos ese producto" },
        { status: 404 }
      );
    }
    await audit({
      action: "admin.catalog_product_updated",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: product.slug,
      req,
      details: { cambios: Object.keys(patch) },
    });
    return NextResponse.json({ ok: true, product });
  } catch (error) {
    console.error("PATCH /api/admin/catalog error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar el producto" },
      { status: 500 }
    );
  }
}

/* ---------- DELETE ---------- */

export async function DELETE(req: NextRequest) {
  const guard = await requirePermission("products", "delete")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, deleteSchema);
    if (!parsed.ok) return parsed.response;
    const deleted = await deleteCatalogProduct(parsed.data.id);
    if (!deleted) {
      return NextResponse.json(
        { error: "No encontramos ese producto" },
        { status: 404 }
      );
    }
    await audit({
      action: "admin.catalog_product_deleted",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: parsed.data.id,
      req,
      details: null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/catalog error:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar el producto" },
      { status: 500 }
    );
  }
}

/* Helper: unicidad de SKU sin importar el modelo completo */
async function dbCheckSku(sku: string): Promise<boolean> {
  const { db } = await import("@/lib/db");
  const row = await db.productVariant.findFirst({ where: { sku } });
  return Boolean(row);
}
