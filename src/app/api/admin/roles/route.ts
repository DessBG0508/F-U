import { NextRequest, NextResponse } from "next/server";
import { getRoleMatrix } from "@/lib/data";
import { requirePermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/roles — matriz de roles y permisos para la UI
 * (requiere users:read; la EDICIÓN de roles es superadmin vía PATCH
 * /api/admin/users, y los elementos sin permiso se OCULTAN en la UI).
 */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("users", "read")(req);
  if (guard.response) return guard.response;

  try {
    const roles = await getRoleMatrix();
    return NextResponse.json({
      ok: true,
      roles,
      canManage: guard.roles.includes("superadmin"),
    });
  } catch (error) {
    console.error("GET /api/admin/roles error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar la matriz de roles" },
      { status: 500 }
    );
  }
}
