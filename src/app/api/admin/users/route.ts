import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  clampListLimit,
  createUser,
  deleteUserById,
  findUserByEmail,
  findUserById,
  listUsersWithRoles,
  setUserRoles,
  updateUserProfile,
  blockUser,
  unblockUser,
  ROLE_SEED,
  type RowUserWithRoles,
} from "@/lib/data";
import { hashPassword } from "@/lib/auth";
import { assertPasswordUsable } from "@/lib/password-policy";
import { requirePermission, isSuperadmin, invalidateRbacCache } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/users — gestión de usuarios con RBAC granular:
 *
 *   GET    → users:read    (admin, support, superadmin)
 *   POST   → users:create  (admin, support, superadmin)
 *            · asignar ROLES al crear: SOLO superadmin
 *   PATCH  → users:update  (admin, support, superadmin)
 *            · body.roles  → reasignación de roles: SOLO superadmin
 *              (no se puede auto-modificar los roles propios ni degradar
 *               la cuenta primaria admin@fuperfumes.com)
 *            · name/phone  → edición de perfil (soporte incluye clientes)
 *   DELETE → users:delete  (solo superadmin posee esta acción)
 *
 * Todos los intentos denegados se registran en audit_logs.
 */

const VALID_ROLES = ROLE_SEED.map((r) => r.id);
const PRIMARY_ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? "admin@fuperfumes.com")
  .trim()
  .toLowerCase();

const createSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().max(160),
  password: z.string().min(12).max(128),
  phone: z.string().max(24).nullable().optional(),
  role: z.string().max(20).optional(),
});

const patchSchema = z
  .object({
    userId: z.string().min(4).max(80),
    roles: z.array(z.string().max(20)).max(6).optional(),
    name: z.string().min(2).max(80).optional(),
    phone: z.string().max(24).nullable().optional(),
    blocked: z.boolean().optional(),
    blockReason: z.string().max(200).optional(),
  })
  .refine(
    (d) =>
      d.roles !== undefined ||
      d.name !== undefined ||
      d.phone !== undefined ||
      d.blocked !== undefined,
    { message: "Nada que actualizar" }
  );

function denySuperadminRequired(
  req: NextRequest,
  actorEmail: string,
  actorRoles: string[],
  action: string
): NextResponse {
  audit({
    action: AUDIT_ACTIONS.rbacAccessDenied,
    userEmail: actorEmail,
    resource: `users:${action}`,
    req,
    role: actorRoles[0] ?? null,
    details: { accion: action, motivo: "requiere superadmin" },
  });
  return NextResponse.json(
    { error: "Esta acción requiere el rol superadministrador" },
    { status: 403 }
  );
}

/* GET /api/admin/users — usuarios + roles asignados */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("users", "read")(req);
  if (guard.response) return guard.response;

  try {
    /* AUDITORÍA B16 — paginación: ?limit (default 200, máx 500). */
    const { searchParams } = new URL(req.url);
    const rawLimit = searchParams.get("limit");
    const limit = rawLimit !== null ? clampListLimit(rawLimit) : 200;
    const users = await listUsersWithRoles(limit);
    return NextResponse.json({ ok: true, users, limit });
  } catch (error) {
    console.error("GET /api/admin/users error:", error);
    return NextResponse.json(
      { error: "No se pudieron cargar los usuarios" },
      { status: 500 }
    );
  }
}

/* POST /api/admin/users — crear usuario (cliente o miembro del equipo) */
export async function POST(req: NextRequest) {
  const guard = await requirePermission("users", "create")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, createSchema);
    if (!parsed.ok) return parsed.response;

    const { name, email, password, phone, role } = parsed.data;

    // Asignar un rol al crear = gestión de roles → solo superadmin.
    let rolesToAssign: string[] = [];
    if (role && role !== "customer") {
      if (!VALID_ROLES.includes(role)) {
        return NextResponse.json(
          { error: "Rol desconocido" },
          { status: 400 }
        );
      }
      if (!isSuperadmin(guard.roles)) {
        return denySuperadminRequired(
          req,
          guard.user.email,
          guard.roles,
          "assign_role_on_create"
        );
      }
      rolesToAssign = [role];
    }

    const existing = await findUserByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: "Ya existe una cuenta con ese correo" },
        { status: 409 }
      );
    }

    const pwError = await assertPasswordUsable(password);
    if (pwError) {
      return NextResponse.json({ error: pwError }, { status: 400 });
    }

    const user = await createUser({
      name,
      email,
      phone: phone ?? null,
      passwordHash: hashPassword(password),
      role: "CLIENTE", // la columna heredada se sincroniza en setUserRoles
    });

    if (rolesToAssign.length > 0) {
      await setUserRoles(user.id, rolesToAssign, guard.user.email);
    }
    invalidateRbacCache(user.id);

    await audit({
      action: AUDIT_ACTIONS.adminUserCreated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: user.email,
      req,
      details: { nuevoUserId: user.id, roles: rolesToAssign },
    });

    return NextResponse.json({
      ok: true,
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (error) {
    console.error("POST /api/admin/users error:", error);
    return NextResponse.json(
      { error: "No se pudo crear el usuario" },
      { status: 500 }
    );
  }
}

/* PATCH /api/admin/users — roles (superadmin) o perfil (name/phone) */
export async function PATCH(req: NextRequest) {
  const guard = await requirePermission("users", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    const { userId, roles, name, phone, blocked, blockReason } = parsed.data;

    const target = await findUserById(userId);
    if (!target) {
      return NextResponse.json(
        { error: "No encontramos ese usuario" },
        { status: 404 }
      );
    }

    /* ---------- Bloqueo de usuario problemático ---------- */
    if (blocked !== undefined) {
      // Moderación: solo admin y superadmin (no support).
      const canModerate = guard.roles.some((r) =>
        ["superadmin", "admin"].includes(r)
      );
      if (!canModerate) {
        return denySuperadminRequired(
          req,
          guard.user.email,
          guard.roles,
          blocked ? "block_user" : "unblock_user"
        );
      }
      if (userId === guard.user.id) {
        return NextResponse.json(
          { error: "No puedes bloquear tu propia cuenta" },
          { status: 400 }
        );
      }
      const targetRolesForBlock = await listUsersWithRoles(500).then(
        (all) =>
          all.find((u: RowUserWithRoles) => u.id === userId)?.roles ?? []
      );
      if (
        targetRolesForBlock.includes("superadmin") ||
        target.email === PRIMARY_ADMIN_EMAIL
      ) {
        return NextResponse.json(
          { error: "No se puede bloquear una cuenta de dirección" },
          { status: 400 }
        );
      }

      const updated = blocked
        ? await blockUser(
            userId,
            blockReason?.trim() || "Usuario problemático (moderación)"
          )
        : await unblockUser(userId);
      invalidateRbacCache(userId);

      await audit({
        action: blocked
          ? AUDIT_ACTIONS.adminUserBlocked
          : AUDIT_ACTIONS.adminUserUnblocked,
        userId: guard.user.id,
        userEmail: guard.user.email,
        role: guard.roles[0] ?? null,
        resource: target.email,
        req,
        details: {
          motivo: blocked ? (blockReason ?? null) : null,
          bloqueado: blocked,
        },
      });

      return NextResponse.json({ ok: true, blocked, user: updated ? { id: updated.id } : null });
    }

    const targetRoles = await listUsersWithRoles(500).then(
      (all) => all.find((u: RowUserWithRoles) => u.id === userId)?.roles ?? []
    );
    const targetIsPrimaryAdmin = target.email === PRIMARY_ADMIN_EMAIL;
    const targetIsSuper = targetRoles.includes("superadmin") || targetIsPrimaryAdmin;

    /* ---------- Reasignación de roles: SOLO superadmin ---------- */
    if (roles !== undefined) {
      if (!isSuperadmin(guard.roles)) {
        return denySuperadminRequired(
          req,
          guard.user.email,
          guard.roles,
          "assign_roles"
        );
      }
      if (userId === guard.user.id) {
        return NextResponse.json(
          { error: "No puedes modificar tus propios roles (protección de bloqueo)" },
          { status: 400 }
        );
      }
      if (targetIsPrimaryAdmin) {
        return NextResponse.json(
          { error: "La cuenta primaria de administración mantiene sus roles" },
          { status: 400 }
        );
      }

      const unknown = roles.filter((r) => !VALID_ROLES.includes(r));
      if (unknown.length > 0) {
        return NextResponse.json(
          { error: `Roles desconocidos: ${unknown.join(", ")}` },
          { status: 400 }
        );
      }

      // ¿Quedaría el sistema sin superadmins?
      const all = await listUsersWithRoles(500);
      const otherSupers = all.filter(
        (u) =>
          u.id !== userId &&
          u.roles.includes("superadmin") &&
          u.email !== PRIMARY_ADMIN_EMAIL
      );
      const removingSuper =
        targetRoles.includes("superadmin") && !roles.includes("superadmin");
      if (removingSuper && otherSupers.length === 0) {
        return NextResponse.json(
          { error: "Debe existir al menos un superadministrador" },
          { status: 400 }
        );
      }

      await setUserRoles(userId, roles, guard.user.email);
      invalidateRbacCache(userId);

      const added = roles.filter((r) => !targetRoles.includes(r));
      const removed = targetRoles.filter((r) => !roles.includes(r));
      await audit({
        action: AUDIT_ACTIONS.adminRolesAssigned,
        userId: guard.user.id,
        userEmail: guard.user.email,
        role: guard.roles[0] ?? null,
        resource: target.email,
        req,
        details: {
          usuario: target.email,
          asignados: added,
          revocados: removed,
          finales: roles,
        },
      });

      return NextResponse.json({ ok: true, roles });
    }

    /* ---------- Edición de perfil (name / phone) ---------- */
    if (targetIsSuper && !isSuperadmin(guard.roles)) {
      return denySuperadminRequired(
        req,
        guard.user.email,
        guard.roles,
        "edit_superadmin_profile"
      );
    }

    const updated = await updateUserProfile(userId, {
      ...(name !== undefined ? { name } : {}),
      ...(phone !== undefined ? { phone } : {}),
    });
    invalidateRbacCache(userId);

    await audit({
      action: AUDIT_ACTIONS.adminUserUpdated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: target.email,
      req,
      details: {
        campos: [
          name !== undefined && "name",
          phone !== undefined && "phone",
        ].filter(Boolean),
      },
    });

    return NextResponse.json({
      ok: true,
      user: updated
        ? { id: updated.id, name: updated.name, phone: updated.phone }
        : null,
    });
  } catch (error) {
    console.error("PATCH /api/admin/users error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar el usuario" },
      { status: 500 }
    );
  }
}

/* DELETE /api/admin/users?id=… — eliminar usuario (solo superadmin) */
export async function DELETE(req: NextRequest) {
  const guard = await requirePermission("users", "delete")(req);
  if (guard.response) return guard.response;

  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: "Falta el id del usuario" },
        { status: 400 }
      );
    }
    if (id === guard.user.id) {
      return NextResponse.json(
        { error: "No puedes eliminar tu propia cuenta" },
        { status: 400 }
      );
    }

    const target = await findUserById(id);
    if (!target) {
      return NextResponse.json(
        { error: "No encontramos ese usuario" },
        { status: 404 }
      );
    }
    if (target.email === PRIMARY_ADMIN_EMAIL) {
      return NextResponse.json(
        { error: "La cuenta primaria de administración no se puede eliminar" },
        { status: 400 }
      );
    }

    const ok = await deleteUserById(id);
    invalidateRbacCache(id);

    await audit({
      action: AUDIT_ACTIONS.adminUserDeleted,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: target.email,
      req,
      details: { eliminadoId: id },
    });

    return NextResponse.json({ ok });
  } catch (error) {
    console.error("DELETE /api/admin/users error:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar el usuario" },
      { status: 500 }
    );
  }
}
