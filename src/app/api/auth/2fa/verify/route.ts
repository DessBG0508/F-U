import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findUserById, updateUserSecurity } from "@/lib/data";
import {
  clearPreauthCookie,
  publicUser,
  readPreauthUid,
  setSessionCookie,
} from "@/lib/auth";
import { authRateGuard } from "@/lib/admin-guard";
import { validateBody } from "@/lib/validation";
import { decryptSecret, verifyTotpCode } from "@/lib/totp";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/2fa/verify — segundo factor para cuentas con 2FA.
 * Requiere la cookie de PRE-autenticación emitida por /api/auth/login.
 * Si el usuario aún no tenía 2FA activa (enrolamiento forzado del admin),
 * este endpoint la ACTIVA y después emite la sesión completa.
 */

const verifySchema = z.object({
  code: z
    .string()
    .regex(/^\d{6}$/, "Código de 6 dígitos requerido"),
});

export async function POST(req: NextRequest) {
  try {
    const limited = await authRateGuard(req, "auth-2fa");
    if (limited) return limited;

    const parsed = await validateBody(req, verifySchema);
    if (!parsed.ok) return parsed.response;

    const uid = await readPreauthUid();
    if (!uid) {
      return NextResponse.json(
        { error: "La verificación expiró — inicia sesión de nuevo" },
        { status: 401 }
      );
    }

    const user = await findUserById(uid);
    if (!user) {
      await clearPreauthCookie();
      return NextResponse.json(
        { error: "Cuenta no encontrada" },
        { status: 401 }
      );
    }

    const secret = decryptSecret(user.totpSecret);
    if (!secret) {
      return NextResponse.json(
        { error: "2FA no configurada — inicia sesión de nuevo" },
        { status: 400 }
      );
    }

    if (!verifyTotpCode(secret, parsed.data.code)) {
      return NextResponse.json(
        { error: "Código incorrecto — revisa tu app autenticadora" },
        { status: 400 }
      );
    }

    if (!user.totpEnabled) {
      await updateUserSecurity(user.id, { totpEnabled: true });
      await audit({
        action: AUDIT_ACTIONS.auth2faEnrolled,
        userId: user.id,
        userEmail: user.email,
        req,
      });
    }

    await setSessionCookie(user.id);
    await clearPreauthCookie();

    return NextResponse.json({
      ok: true,
      user: publicUser({
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        totpEnabled: true,
      }),
    });
  } catch (error) {
    console.error("POST /api/auth/2fa/verify error:", error);
    return NextResponse.json(
      { error: "No se pudo verificar el código" },
      { status: 500 }
    );
  }
}
