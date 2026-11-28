import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { listAuditLogs } from "@/lib/data";
import { requirePermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/audit — bitácora de seguridad con filtros
 * (requiere permiso audit_logs:read; rate limit 60/min):
 *   ?userEmail=…&action=…&from=YYYY-MM-DD&to=YYYY-MM-DD&limit=100
 */

const querySchema = z.object({
  userEmail: z.string().max(160).optional(),
  action: z.string().max(60).optional(),
  from: z.string().max(32).optional(),
  to: z.string().max(32).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

export async function GET(req: NextRequest) {
  const guard = await requirePermission("audit_logs", "read")(req);
  if (guard.response) return guard.response;

  try {
    const params = new URL(req.url).searchParams;
    const raw = Object.fromEntries(params.entries());
    const cleaned = Object.fromEntries(
      Object.entries(raw).filter(([, v]) => v && v.trim().length > 0)
    );
    const query = querySchema.safeParse(cleaned);
    if (!query.success) {
      return NextResponse.json(
        { error: "Filtros de búsqueda inválidos" },
        { status: 400 }
      );
    }

    const logs = await listAuditLogs({
      userEmail: query.data.userEmail,
      action: query.data.action,
      from: query.data.from,
      to: query.data.to,
      limit: query.data.limit ?? 150,
    });

    return NextResponse.json({ ok: true, logs });
  } catch (error) {
    console.error("GET /api/admin/audit error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar la bitácora" },
      { status: 500 }
    );
  }
}
