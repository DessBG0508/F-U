import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { setNotes } from "@/lib/catalog";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/catalog/notes — editor de la pirámide olfativa.
 * POST reemplaza el set completo del producto (transacción del editor:
 * se envían las notas vigentes ordenadas). RBAC: products:update.
 */

const setSchema = z.object({
  productId: z.string().min(4).max(64),
  notes: z
    .array(
      z.object({
        noteType: z.enum(["salida", "corazon", "fondo"]),
        ingredient: z.string().trim().min(1).max(80),
        sortOrder: z.number().int().min(0).max(99).optional(),
      })
    )
    .max(30),
});

export async function POST(req: NextRequest) {
  const guard = await requirePermission("products", "update")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, setSchema);
    if (!parsed.ok) return parsed.response;
    await setNotes(parsed.data.productId, parsed.data.notes);
    await audit({
      action: "admin.catalog_notes_updated",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: parsed.data.productId,
      req,
      details: { total: parsed.data.notes.length },
    });
    return NextResponse.json({ ok: true, count: parsed.data.notes.length });
  } catch (error) {
    console.error("POST /api/admin/catalog/notes error:", error);
    return NextResponse.json(
      { error: "No se pudieron guardar las notas" },
      { status: 500 }
    );
  }
}
