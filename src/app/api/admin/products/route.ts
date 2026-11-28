import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createProduct,
  deleteProduct,
  findProductById,
  listProducts,
  updateProduct,
} from "@/lib/data";
import { requirePermission, canEditPrices } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * CRUD de productos con RBAC granular:
 *   GET    → products:read    (admin, editor, superadmin)
 *   POST   → products:create  (admin, editor*, superadmin)
 *   PATCH  → products:update  (admin, editor*, superadmin)
 *   DELETE → products:delete  (admin, superadmin)
 *   * editor trata el catálogo pero SIN precios: si el actor no puede
 *     editar precios (regla canEditPrices), los campos price /
 *     comparePrice / sizes[].price se ignoran y se conservan los valores
 *     existentes (criterio "CRUD productos, sin precios ni pedidos").
 * Rate limit 60/min · bodies con zod · todas las acciones auditan.
 */

const sizeSchema = z.object({
  ml: z.number().int().min(1).max(1000),
  label: z.string().max(40).optional(),
  price: z.number().int().min(0),
  image: z.string().max(500).optional(),
});

const productSchema = z.object({
  slug: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug inválido (minúsculas-con-guiones)"),
  name: z.string().min(2).max(120),
  subtitle: z.string().min(2).max(160),
  category: z.enum(["MUJER", "HOMBRE", "UNISEX", "KIT"]),
  family: z.string().min(2).max(40),
  type: z.string().min(2).max(40),
  description: z.string().min(4).max(2000),
  notesTop: z.string().max(300),
  notesHeart: z.string().max(300),
  notesBase: z.string().max(300),
  duration: z.string().max(80),
  projection: z.string().max(80),
  sizes: z.array(sizeSchema).min(1),
  price: z.number().int().min(0),
  comparePrice: z.number().int().min(0).nullable().optional(),
  isNew: z.boolean().default(false),
  featured: z.boolean().default(false),
  active: z.boolean().default(true),
  rating: z.number().min(0).max(5).default(4.5),
  reviews: z.number().int().min(0).default(32),
  image: z.string().min(1).max(500),
});

/* Para PATCH: campos estrictamente opcionales SIN defaults — así un toggle
   de `active` no sobrescribe isNew/featured/rating/reviews con valores
   por defecto (zod aplica .default() incluso en .partial()). */
const patchSchema = productSchema.partial().extend({
  isNew: z.boolean().optional(),
  featured: z.boolean().optional(),
  active: z.boolean().optional(),
  rating: z.number().min(0).max(5).optional(),
  reviews: z.number().int().min(0).optional(),
});

/* GET /api/admin/products — todos los productos, incluidos inactivos */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("products", "read")(req);
  if (guard.response) return guard.response;
  try {
    const products = await listProducts(true);
    return NextResponse.json({ ok: true, products });
  } catch (error) {
    console.error("GET /api/admin/products error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el catálogo" },
      { status: 500 }
    );
  }
}

/* POST /api/admin/products — crear producto */
export async function POST(req: NextRequest) {
  const guard = await requirePermission("products", "create")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, productSchema);
    if (!parsed.ok) return parsed.response;

    let data = parsed.data;
    const priceAllowed = canEditPrices(guard.roles);
    if (!priceAllowed) {
      // Editor sin permiso de precios: alta con precio pendiente (0).
      data = {
        ...data,
        price: 0,
        comparePrice: null,
        sizes: data.sizes.map((s) => ({ ...s, price: 0 })),
      };
    }

    const created = await createProduct({
      ...data,
      comparePrice: data.comparePrice ?? null,
    });

    await audit({
      action: AUDIT_ACTIONS.adminProductCreated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: created.slug,
      req,
      details: {
        name: created.name,
        price: created.price,
        precioRestringido: !priceAllowed,
      },
    });

    return NextResponse.json({ ok: true, product: created });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.includes("duplicate key") || msg.includes("Unique")) {
      return NextResponse.json(
        { error: "Ya existe un producto con ese slug" },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/products error:", error);
    return NextResponse.json(
      { error: "No se pudo crear el producto" },
      { status: 500 }
    );
  }
}

/* PATCH /api/admin/products — actualizar (incluye activar/desactivar) */
export async function PATCH(req: NextRequest) {
  const guard = await requirePermission("products", "update")(req);
  if (guard.response) return guard.response;
  try {
    const raw = await req.json();
    const { id, ...patch } = (raw ?? {}) as { id?: string } & Record<string, unknown>;
    if (!id) {
      return NextResponse.json(
        { error: "Falta el id del producto" },
        { status: 400 }
      );
    }

    const parsed = patchSchema.safeParse(patch);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      );
    }

    let patchData = parsed.data;
    const priceAllowed = canEditPrices(guard.roles);
    if (!priceAllowed) {
      // El editor conserva los precios existentes: sus campos se descartan.
      const { price: _p, comparePrice: _c, sizes: _s, ...rest } = patchData;
      patchData = rest;
    }

    const updated = await updateProduct(id, patchData);
    if (!updated) {
      return NextResponse.json(
        { error: "No encontramos ese producto" },
        { status: 404 }
      );
    }

    await audit({
      action: AUDIT_ACTIONS.adminProductUpdated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: updated.slug,
      req,
      details: {
        campos: Object.keys(patchData),
        precioRestringido: !priceAllowed,
      },
    });

    return NextResponse.json({ ok: true, product: updated });
  } catch (error) {
    console.error("PATCH /api/admin/products error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar el producto" },
      { status: 500 }
    );
  }
}

/* DELETE /api/admin/products?id=... — eliminar producto */
export async function DELETE(req: NextRequest) {
  const guard = await requirePermission("products", "delete")(req);
  if (guard.response) return guard.response;
  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: "Falta el id del producto" },
        { status: 400 }
      );
    }

    const existing = await findProductById(id);
    const ok = await deleteProduct(id);
    if (!ok) {
      return NextResponse.json(
        { error: "No encontramos ese producto" },
        { status: 404 }
      );
    }

    await audit({
      action: AUDIT_ACTIONS.adminProductDeleted,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: existing?.slug ?? id,
      req,
      details: { name: existing?.name ?? null },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/products error:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar el producto" },
      { status: 500 }
    );
  }
}
