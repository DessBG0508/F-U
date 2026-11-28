import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  listPrivacyRequests,
  listSubscribers,
  listPendingConfirmations,
  resolvePrivacyRequestById,
  purgeExpiredData,
  ensurePrivacySeed,
} from "@/lib/data";
import { requirePermission, isSuperadmin } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/privacy — gestión de privacidad para el equipo (RBAC):
 *
 *   GET    → users:read    — solicitudes ARCO + suscripciones pendientes
 *                            de doble opt-in + listas de re-permission.
 *   POST   → users:update  — resolver una solicitud
 *                            (body: { id, status: RESOLVED | REJECTED }).
 *   DELETE → superadmin    — ejecutar la purga de retención a demanda
 *                            (el cron semanal la ejecuta automáticamente
 *                            y reporta vía audit_logs).
 */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("users", "read")(req);
  if (guard.response) return guard.response;

  try {
    await ensurePrivacySeed();
    const [requests, subscribers, pendingConfirm] = await Promise.all([
      listPrivacyRequests({ limit: 150 }),
      listSubscribers(),
      listPendingConfirmations(),
    ]);

    const rePermission = subscribers
      .filter((s) => s.status === "RE_PERMISSION")
      .slice(0, 60);

    return NextResponse.json({
      ok: true,
      requests,
      pendingConfirm,
      rePermission,
      stats: {
        total: requests.length,
        pendientes: requests.filter((r) => r.status === "PENDING").length,
        access: requests.filter((r) => r.type === "ACCESS").length,
        rectify: requests.filter((r) => r.type === "RECTIFY").length,
        cancel: requests.filter((r) => r.type === "CANCEL").length,
        oppose: requests.filter((r) => r.type === "OPPOSE").length,
      },
    });
  } catch (error) {
    console.error("GET /api/admin/privacy error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el panel de privacidad" },
      { status: 500 }
    );
  }
}

const resolveSchema = z.object({
  id: z.string().min(6).max(80),
  status: z.enum(["RESOLVED", "REJECTED"]),
  nota: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  const guard = await requirePermission("users", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, resolveSchema);
    if (!parsed.ok) return parsed.response;

    const updated = await resolvePrivacyRequestById(
      parsed.data.id,
      parsed.data.status
    );
    if (!updated) {
      return NextResponse.json(
        { error: "No encontramos esa solicitud" },
        { status: 404 }
      );
    }

    await audit({
      action: "privacy.request_resolved",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: updated.id,
      req,
      details: {
        tipo: updated.type,
        estado: updated.status,
        nota: parsed.data.nota ?? null,
      },
    });

    return NextResponse.json({ ok: true, request: updated });
  } catch (error) {
    console.error("POST /api/admin/privacy error:", error);
    return NextResponse.json(
      { error: "No se pudo resolver la solicitud" },
      { status: 500 }
    );
  }
}

/* DELETE — purga de retención a demanda (superadmin) */
export async function DELETE(req: NextRequest) {
  const guard = await requirePermission("audit_logs", "read")(req);
  if (guard.response) return guard.response;
  if (!isSuperadmin(guard.roles)) {
    await audit({
      action: "rbac.access_denied",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: "privacy:purge",
      req,
      details: { accion: "purge", motivo: "requiere superadmin" },
    });
    return NextResponse.json(
      { error: "Esta acción requiere el rol superadministrador" },
      { status: 403 }
    );
  }

  try {
    const report = await purgeExpiredData();
    await audit({
      action: "privacy.retention_purge",
      userId: guard.user.id,
      userEmail: guard.user.email,
      req,
      details: {
        auditLogsDeleted: report.auditLogsDeleted,
        revokedTokensDeleted: report.revokedTokensDeleted,
        ordersDeleted: report.ordersDeleted,
        usersAnonymized: report.usersAnonymized,
        subscribersRePermission: report.subscribersRePermission.length,
      },
    });
    return NextResponse.json({ ok: true, report });
  } catch (error) {
    console.error("DELETE /api/admin/privacy error:", error);
    return NextResponse.json(
      { error: "No se pudo ejecutar la purga de retención" },
      { status: 500 }
    );
  }
}
