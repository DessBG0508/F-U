import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteVariant,
  setDefaultVariant,
  upsertVariant,
} from "@/lib/catalog";
import { requirePermission, canEditPrices } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/catalog/variants — edición inline de variantes (30/50/100 ml)
 * con stock por variante. RBAC: products:update (POST/PATCH) y
 * products:delete (DELETE).
 */

const upsertSchema = z.object({
  id: z.string().max(64).optional(),
  productId: z.string().min(4).max(64),
  sizeMl: z.number().int().min(2).max(1000),
  price: z.number().int().min(1).max(100000),
  oldPrice: z.number().int().min(1).max(100000).nullable().optional(),
  stock: z.number().int().min(0).max(9999).default(0),
  sku: z.string().trim().max(40).optional(),
  barcode: z.string().trim().max(40).nullable().optional(),
  isDefault: z.boolean().optional(),
});

const patchSchema = z.object({
  id: z.string().min(4).max(64),
  sizeMl: z.number().int().min(2).max(1000).optional(),
  price: z.number().int().min(1).max(100000).optional(),
  oldPrice: z.number().int().min(1).max(100000).nullable().optional(),
  stock: z.number().int().min(0).max(9999).optional(),
  barcode: z.string().trim().max(40).nullable().optional(),
  isDefault: z.boolean().optional(),
});

const deleteSchema = z.object({ id: z.string().min(4).max(64) });

export async function POST(req: NextRequest) {
  const guard = await requirePermission("products", "update")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, upsertSchema);
    if (!parsed.ok) return parsed.response;
    /* AUDITORÍA B8/H4 — field-level RBAC de precios:
     *  · update (con id): editor conserva el precio actual (se descarta el suyo)
     *  · creación: sin canEditPrices se rechaza (no hay precio previo que conservar) */
    if (!canEditPrices(guard.roles)) {
      if (parsed.data.id) {
        const { price: _p, oldPrice: _o, ...rest } = parsed.data;
        parsed.data = rest as typeof parsed.data;
      } else {
        return NextResponse.json(
          { error: "Tu rol no puede asignar precios" },
          { status: 403 }
        );
      }
    }
    if (parsed.data.isDefault && parsed.data.id) {
      await setDefaultVariant(parsed.data.productId, parsed.data.id);
    }
    const variant = await upsertVariant(parsed.data);
    await audit({
      action: "admin.catalog_variant_saved",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: variant.sku,
      req,
      details: { ml: variant.sizeMl, precio: variant.price, stock: variant.stock },
    });
    return NextResponse.json({ ok: true, variant });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes("Unique constraint")) {
      return NextResponse.json(
        { error: "Ya existe una variante con ese SKU o ese tamaño" },
        { status: 400 }
      );
    }
    console.error("POST /api/admin/catalog/variants error:", error);
    return NextResponse.json(
      { error: "No se pudo guardar la variante" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requirePermission("products", "update")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    const { id, ...fullPatch } = parsed.data;
    /* AUDITORÍA B8/H4: sin canEditPrices, price/oldPrice del editor se descartan. */
    let patch = fullPatch;
    if (!canEditPrices(guard.roles)) {
      const { price: _p, oldPrice: _o, ...rest } = fullPatch;
      patch = rest;
    }
    const existing = await dbFindVariant(id);
    if (!existing) {
      return NextResponse.json(
        { error: "No encontramos esa variante" },
        { status: 404 }
      );
    }
    if (patch.isDefault) {
      await setDefaultVariant(existing.productId, id);
      delete patch.isDefault;
    }
    const variant = await upsertVariant({ id, productId: existing.productId, sizeMl: existing.sizeMl, price: existing.price, ...patch });
    await audit({
      action: "admin.catalog_variant_updated",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: variant.sku,
      req,
      details: { cambios: Object.keys(patch) },
    });
    return NextResponse.json({ ok: true, variant });
  } catch (error) {
    console.error("PATCH /api/admin/catalog/variants error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar la variante" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requirePermission("products", "delete")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, deleteSchema);
    if (!parsed.ok) return parsed.response;
    const deleted = await deleteVariant(parsed.data.id);
    if (!deleted) {
      return NextResponse.json(
        { error: "No encontramos esa variante" },
        { status: 404 }
      );
    }
    await audit({
      action: "admin.catalog_variant_deleted",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: parsed.data.id,
      req,
      details: null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/catalog/variants error:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar la variante" },
      { status: 500 }
    );
  }
}

async function dbFindVariant(id: string): Promise<{ productId: string; sizeMl: number; price: number } | null> {
  const { db } = await import("@/lib/db");
  return db.productVariant.findUnique({
    where: { id },
    select: { productId: true, sizeMl: true, price: true },
  });
}
