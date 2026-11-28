import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import {
  ALL_PERMISSIONS,
  getUserPermissions,
  getUserRoleIds,
  type PermissionMap,
  type RbacAction,
  type RbacResource,
} from "@/lib/data";

/**
 * RBAC GRANULAR — F&U Perfumes.
 *
 * Uso como middleware de route handler (firma curry, devuelve un guard
 * que la ruta DEBE inspeccionar y devolver `response` si existe):
 *
 *   export async function POST(req: NextRequest) {
 *     const guard = await requirePermission("products", "create")(req);
 *     if (guard.response) return guard.response;
 *     // … guard.user y guard.roles disponibles aquí
 *   }
 *
 * Comportamiento:
 *  · 401 si no hay sesión.
 *  · Rate limit 60/min por usuario autenticado (mismo presupuesto que
 *    el antiguo requireAdmin).
 *  · 403 + entrada en audit_logs (`rbac.access_denied`) si el usuario
 *    carece del permiso (resource, action). TODO intento denegado queda
 *    registrado — criterio de aceptación del sistema RBAC.
 *  · Retrocompatibilidad: cuentas con users.role='ADMIN' pero sin filas
 *    en user_roles se tratan como superadmin (instalaciones previas).
 */

export type { RbacResource, RbacAction, PermissionMap };

export const STAFF_ROLES = [
  "superadmin",
  "admin",
  "editor",
  "finance",
  "support",
] as const;

export type PermissionGuard =
  | {
      user: SessionUser;
      roles: string[];
      permissions: PermissionMap;
      can: (resource: RbacResource, action: RbacAction) => boolean;
      response?: undefined;
    }
  | {
      user?: undefined;
      roles?: undefined;
      permissions?: undefined;
      can?: undefined;
      response: NextResponse;
    };

/* ---------- Resolución de acceso con caché TTL ---------- */

type AccessCache = { roles: string[]; permissions: PermissionMap; at: number };
const CACHE_TTL_MS = 30_000;
const accessCache = new Map<string, AccessCache>();

export function invalidateRbacCache(userId?: string): void {
  if (userId) accessCache.delete(userId);
  else accessCache.clear();
}

export async function resolveAccess(user: SessionUser): Promise<{
  roles: string[];
  permissions: PermissionMap;
}> {
  const cached = accessCache.get(user.id);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { roles: cached.roles, permissions: cached.permissions };
  }

  let roles = await getUserRoleIds(user.id);

  // Retrocompatibilidad: ADMIN sin filas RBAC → superadmin efectivo.
  if (roles.length === 0 && user.role === "ADMIN") {
    roles = ["superadmin"];
  }

  const permissions =
    roles.length === 0
      ? {}
      : roles.includes("superadmin")
        ? { ...ALL_PERMISSIONS }
        : await getUserPermissions(user.id);

  accessCache.set(user.id, { roles, permissions, at: Date.now() });
  return { roles, permissions };
}

export function hasPermission(
  permissions: PermissionMap,
  resource: RbacResource,
  action: RbacAction
): boolean {
  return permissions[resource]?.includes(action) ?? false;
}

/* ---------- Guard principal ---------- */

export function requirePermission(resource: RbacResource, action: RbacAction) {
  return async function guard(req: NextRequest): Promise<PermissionGuard> {
    const user = await getSessionUser();
    if (!user) {
      return {
        response: NextResponse.json(
          { error: "Sin sesión activa" },
          { status: 401 }
        ),
      };
    }

    const rl = await rateLimit(`admin:${user.id}`, 60, 60_000);
    if (!rl.ok) {
      return { response: rateLimitedResponse(rl.retryAfterSec) };
    }

    let roles: string[] = [];
    let permissions: PermissionMap = {};
    try {
      const access = await resolveAccess(user);
      roles = access.roles;
      permissions = access.permissions;
    } catch (error) {
      console.error("[rbac] resolveAccess:", error);
      return {
        response: NextResponse.json(
          { error: "No se pudieron verificar los permisos" },
          { status: 500 }
        ),
      };
    }

    if (!hasPermission(permissions, resource, action)) {
      // TODO intento denegado queda en la bitácora — sin excepciones.
      await audit({
        action: "rbac.access_denied",
        userId: user.id,
        userEmail: user.email,
        resource: `${resource}:${action}`,
        req,
        role: roles[0] ?? user.role,
        details: {
          recurso: resource,
          accion: action,
          roles,
          roleColumn: user.role,
        },
      });
      return {
        response: NextResponse.json(
          { error: "No tienes permiso para esta acción" },
          { status: 403 }
        ),
      };
    }

    return {
      user,
      roles,
      permissions,
      can: (res: RbacResource, act: RbacAction) =>
        hasPermission(permissions, res, act),
    };
  };
}

/* ---------- Reglas de negocio derivadas ---------- */

/** ¿Puede este actor editar precios? (superadmin, admin, finance). */
export function canEditPrices(roles: string[]): boolean {
  return roles.some((r) => ["superadmin", "admin", "finance"].includes(r));
}

/** ¿Es superadmin? (gestión de roles y /admin/usuarios). */
export function isSuperadmin(roles: string[]): boolean {
  return roles.includes("superadmin");
}

export function isStaff(roles: string[], legacyRole?: string): boolean {
  return (
    roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r)) ||
    legacyRole === "ADMIN"
  );
}
