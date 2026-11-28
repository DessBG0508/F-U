import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createPaymentMethod,
  deletePaymentMethod,
  listPaymentMethods,
  updatePaymentMethod,
} from "@/lib/data";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit, AUDIT_ACTIONS } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/payment-methods — CRUD completo de cuentas bancarias
 * editables desde /admin/pagos (sin tocar código). RBAC: recurso
 * `settings` — settings:read · create · update · delete.
 */

const methodSchema = z.object({
  bankName: z.string().trim().min(2, "Banco obligatorio").max(120),
  accountHolder: z.string().trim().min(2, "Titular obligatorio").max(160),
  accountNumber: z.string().trim().max(60).default(""),
  clabe: z.string().trim().max(30).default(""),
  swift: z.string().trim().max(30).default(""),
  instructions: z.string().trim().max(1000).default(""),
  isActive: z.boolean().default(true),
  displayOrder: z.number().int().min(0).max(999).default(0),
});

const patchSchema = z.object({
  id: z.string().min(6).max(64),
  bankName: z.string().trim().min(2).max(120).optional(),
  accountHolder: z.string().trim().min(2).max(160).optional(),
  accountNumber: z.string().trim().max(60).optional(),
  clabe: z.string().trim().max(30).optional(),
  swift: z.string().trim().max(30).optional(),
  instructions: z.string().trim().max(1000).optional(),
  isActive: z.boolean().optional(),
  displayOrder: z.number().int().min(0).max(999).optional(),
});

const deleteSchema = z.object({ id: z.string().min(6).max(64) });

/* GET — lista completa (incluye inactivas) */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("settings", "read")(req);
  if (guard.response) return guard.response;

  try {
    const methods = await listPaymentMethods(true);
    return NextResponse.json({ ok: true, methods });
  } catch (error) {
    console.error("GET /api/admin/payment-methods error:", error);
    return NextResponse.json(
      { error: "No se pudieron cargar las cuentas" },
      { status: 500 }
    );
  }
}

/* POST — nueva cuenta bancaria */
export async function POST(req: NextRequest) {
  const guard = await requirePermission("settings", "create")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, methodSchema);
    if (!parsed.ok) return parsed.response;

    const created = await createPaymentMethod(parsed.data);
    await audit({
      action: AUDIT_ACTIONS.adminPaymentMethodCreated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: created.id,
      req,
      details: { banco: created.bankName, titular: created.accountHolder },
    });
    return NextResponse.json({ ok: true, method: created });
  } catch (error) {
    console.error("POST /api/admin/payment-methods error:", error);
    return NextResponse.json(
      { error: "No se pudo crear la cuenta" },
      { status: 500 }
    );
  }
}

/* PATCH — editar cuenta */
export async function PATCH(req: NextRequest) {
  const guard = await requirePermission("settings", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    const { id, ...patch } = parsed.data;

    const updated = await updatePaymentMethod(id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "No encontramos esa cuenta" },
        { status: 404 }
      );
    }
    await audit({
      action: AUDIT_ACTIONS.adminPaymentMethodUpdated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: id,
      req,
      details: { banco: updated.bankName, cambios: Object.keys(patch) },
    });
    return NextResponse.json({ ok: true, method: updated });
  } catch (error) {
    console.error("PATCH /api/admin/payment-methods error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar la cuenta" },
      { status: 500 }
    );
  }
}

/* DELETE — eliminar cuenta */
export async function DELETE(req: NextRequest) {
  const guard = await requirePermission("settings", "delete")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, deleteSchema);
    if (!parsed.ok) return parsed.response;

    const deleted = await deletePaymentMethod(parsed.data.id);
    if (!deleted) {
      return NextResponse.json(
        { error: "No encontramos esa cuenta" },
        { status: 404 }
      );
    }
    await audit({
      action: AUDIT_ACTIONS.adminPaymentMethodDeleted,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: parsed.data.id,
      req,
      details: null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/payment-methods error:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar la cuenta" },
      { status: 500 }
    );
  }
}
