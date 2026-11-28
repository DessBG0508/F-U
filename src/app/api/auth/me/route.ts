import { NextResponse } from "next/server";
import { getSessionUser, maybeRefreshSession, publicUser } from "@/lib/auth";
import { isStaff, resolveAccess } from "@/lib/rbac";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/me — sesión actual con renovación deslizante:
 * si la cookie lleva más de 12 h, se re-emite con nueva ventana de 7 días.
 *
 * Para personal con roles RBAC (superadmin/admin/editor/finance/support)
 * la respuesta incluye `roles` y `permissions` para que la UI OCULTE
 * (no deshabilite) las acciones sin permiso. Los clientes normales no
 * cargan permisos (cero costo).
 */
export async function GET() {
  const user = await getSessionUser();
  if (user) {
    await maybeRefreshSession();

    try {
      const { roles, permissions } = await resolveAccess(user);
      if (isStaff(roles, user.role)) {
        return NextResponse.json({
          user: { ...publicUser(user), roles, permissions },
        });
      }
    } catch (error) {
      // Ante un fallo de RBAC devolvemos el usuario sin permisos extra.
      console.error("GET /api/auth/me rbac:", error);
    }
  }
  return NextResponse.json({ user: user ? publicUser(user) : null });
}
