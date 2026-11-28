import { NextRequest, NextResponse } from "next/server";
import {
  countPendingPayments,
  listAllOrders,
  listProducts,
  listSubscribers,
  listUsers,
} from "@/lib/data";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { rateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { hasPermission, resolveAccess } from "@/lib/rbac";
import type { PermissionMap } from "@/lib/data";
import type { RbacResource, RbacAction } from "@/lib/data";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/overview — datos del panel FILTRADOS POR PERMISOS.
 *
 * Cada sección solo se incluye si el actor tiene el permiso de lectura:
 *   orders      → orders:read        (admin, finance, support, superadmin)
 *   users       → users:read         (admin, support, superadmin)
 *   subscribers → subscribers:read   (admin, support, superadmin)
 *   products    → products:read      (admin, editor, superadmin)
 * La respuesta incluye roles + permissions para que la UI OCULTE
 * pestañas y acciones sin permiso (nunca las deshabilita).
 */

type OverviewPayload = {
  ok: true;
  roles: string[];
  permissions: Record<string, string[]>;
  stats: Record<string, number>;
  orders?: Array<Record<string, unknown>>;
  users?: Array<Record<string, unknown>>;
  subscribers?: Array<Record<string, unknown>>;
};

export async function GET(req: NextRequest) {
  // El panel entra si el actor tiene AL MENOS un permiso de lectura; los
  // permisos concretos deciden qué secciones se devuelven.
  const guard = await overviewGuard(req);
  if (guard.response) return guard.response;
  const { roles, permissions, can } = guard;

  try {
    const [orders, users, subscribers, products, pendingPayments] =
      await Promise.all([
        can("orders", "read") ? listAllOrders() : Promise.resolve([]),
        can("users", "read") ? listUsers() : Promise.resolve([]),
        can("subscribers", "read") ? listSubscribers() : Promise.resolve([]),
        can("products", "read") ? listProducts(true) : Promise.resolve([]),
        can("orders", "read") ? countPendingPayments() : Promise.resolve(0),
      ]);

    const payload: OverviewPayload = {
      ok: true,
      roles,
      permissions,
      stats: {
        ...(can("orders", "read")
          ? {
              orders: orders.length,
              revenue: orders.reduce((sum, o) => sum + o.total, 0),
              pending: orders.filter((o) => o.status === "POR_ENCARGO").length,
              paymentsPending: pendingPayments,
            }
          : {}),
        ...(can("products", "read")
          ? {
              products: products.length,
              activeProducts: products.filter((p) => p.active).length,
            }
          : {}),
        ...(can("users", "read")
          ? { clients: users.length }
          : {}),
        ...(can("subscribers", "read")
          ? { subscribers: subscribers.length }
          : {}),
      },
      ...(can("orders", "read")
        ? {
            orders: orders.map((o) => ({
              id: o.id,
              reference: o.reference,
              customer: o.customer,
              phone: o.phone,
              email: o.email,
              items: o.items,
              total: o.total,
              status: o.status,
              paymentMethod: o.paymentMethod,
              paymentConfirmed: o.paymentConfirmed,
              createdAt: o.createdAt,
            })),
          }
        : {}),
      ...(can("users", "read")
        ? {
            users: users.map((u) => ({
              id: u.id,
              name: u.name,
              email: u.email,
              phone: u.phone,
              role: u.role,
              blockedAt: u.blockedAt,
              blockedReason: u.blockedReason,
              createdAt: u.createdAt,
            })),
          }
        : {}),
      ...(can("subscribers", "read")
        ? {
            subscribers: subscribers.map((s) => ({
              id: s.id,
              name: s.name,
              email: s.email,
              source: s.source,
              createdAt: s.createdAt,
            })),
          }
        : {}),
    };

    return NextResponse.json(payload);
  } catch (error) {
    console.error("GET /api/admin/overview error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el panel" },
      { status: 500 }
    );
  }
}

/* ---------- Helper: acceso con al menos un permiso de lectura ---------- */

type CanFn = (r: RbacResource, a: RbacAction) => boolean;

type OverviewGuard =
  | {
      user: SessionUser;
      roles: string[];
      permissions: PermissionMap;
      can: CanFn;
      response?: undefined;
    }
  | { response: NextResponse };

async function overviewGuard(req: NextRequest): Promise<OverviewGuard> {
  const deny = (status: number, error: string): NextResponse =>
    NextResponse.json({ error }, { status });

  const user = await getSessionUser();
  if (!user) {
    return { response: deny(401, "Sin sesión activa") };
  }

  const rl = await rateLimit(`admin:${user.id}`, 60, 60_000);
  if (!rl.ok) {
    return { response: rateLimitedResponse(rl.retryAfterSec) };
  }

  const { roles, permissions } = await resolveAccess(user);
  const can: CanFn = (resource, action) =>
    hasPermission(permissions, resource, action);

  const anyRead = (
    [
      "orders",
      "products",
      "users",
      "subscribers",
      "settings",
      "audit_logs",
    ] as RbacResource[]
  ).some((r) => can(r, "read"));

  if (!anyRead) {
    await audit({
      action: "rbac.access_denied",
      userId: user.id,
      userEmail: user.email,
      role: roles[0] ?? user.role,
      resource: "overview:read",
      req,
      details: { recurso: "overview", accion: "read", roles },
    });
    return {
      response: deny(403, "No tienes permiso para esta acción"),
    };
  }

  return { user, roles, permissions, can };
}
