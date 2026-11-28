import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findUserById, updateUserSecurity } from "@/lib/data";
import { hashPassword, getSessionUser, verifyPassword } from "@/lib/auth";
import { authRateGuard } from "@/lib/admin-guard";
import { validateBody } from "@/lib/validation";
import { assertPasswordUsable } from "@/lib/password-policy";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/change-password — cambio de contraseña autenticado.
 * Verifica la actual, aplica la política fuerte (12+, mayús/número/
 * símbolo, HIBP) y deja registro en la bitácora de auditoría.
 */

const schema = z.object({
  currentPassword: z.string().min(1, "Escribe tu contraseña actual").max(128),
  newPassword: z
    .string()
    .min(12, "La nueva contraseña necesita al menos 12 caracteres")
    .max(128),
});

export async function POST(req: NextRequest) {
  try {
    const limited = await authRateGuard(req, "auth-passwd");
    if (limited) return limited;

    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Sin sesión activa" }, { status: 401 });
    }

    const parsed = await validateBody(req, schema);
    if (!parsed.ok) return parsed.response;

    const user = await findUserById(session.id);
    if (!user) {
      return NextResponse.json(
        { error: "Cuenta no encontrada" },
        { status: 401 }
      );
    }

    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      return NextResponse.json(
        { error: "La contraseña actual no es correcta" },
        { status: 400 }
      );
    }

    const policyError = await assertPasswordUsable(parsed.data.newPassword);
    if (policyError) {
      return NextResponse.json({ error: policyError }, { status: 400 });
    }

    await updateUserSecurity(session.id, {
      passwordHash: hashPassword(parsed.data.newPassword),
    });

    await audit({
      action: AUDIT_ACTIONS.authPasswordChanged,
      userId: user.id,
      userEmail: user.email,
      req,
    });

    return NextResponse.json({
      ok: true,
      message: "Contraseña actualizada correctamente",
    });
  } catch (error) {
    console.error("POST /api/auth/change-password error:", error);
    return NextResponse.json(
      { error: "No se pudo cambiar la contraseña" },
      { status: 500 }
    );
  }
}
