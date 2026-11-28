import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { bulkUpdateProducts } from "@/lib/catalog";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/catalog/bulk — acciones masivas desde la lista:
 * activar / desactivar / destacar / quitar destaque / asignar a colección.
 * RBAC: products:update.
 */

const bulkSchema = z.object({
  ids: z.array(z.string().min(4).max(64)).min(1).max(200),
  action: z.enum(["activate", "deactivate", "feature", "unfeature", "collection"]),
  collectionId: z.string().min(4).max(64).optional(),
});

export async function POST(req: NextRequest) {
  const guard = await requirePermission("products", "update")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, bulkSchema);
    if (!parsed.ok) return parsed.response;
    if (parsed.data.action === "collection" && !parsed.data.collectionId) {
      return NextResponse.json(
        { error: "Indica la colección de destino" },
        { status: 400 }
      );
    }
    const affected = await bulkUpdateProducts(
      parsed.data.ids,
      parsed.data.action,
      parsed.data.collectionId
    );
    await audit({
      action: "admin.catalog_bulk",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: parsed.data.action,
      req,
      details: { productos: affected, ids: parsed.data.ids.length },
    });
    return NextResponse.json({ ok: true, affected });
  } catch (error) {
    console.error("POST /api/admin/catalog/bulk error:", error);
    return NextResponse.json(
      { error: "No se pudo aplicar la acción masiva" },
      { status: 500 }
    );
  }
}
