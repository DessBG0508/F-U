import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createUser, findUserByEmail } from "@/lib/data";
import {
  hashPassword,
  publicUser,
  setSessionCookie,
} from "@/lib/auth";
import { authRateGuard } from "@/lib/admin-guard";
import { botFieldsSchema, validateBody } from "@/lib/validation";
import { botGuard } from "@/lib/captcha";
import { assertPasswordUsable } from "@/lib/password-policy";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";
import { clientIp } from "@/lib/rate-limit";
import { notifyWelcome } from "@/lib/mail-notify";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/register — registro con política de contraseñas fuerte
 * (12+ chars, mayúscula/minúscula/número/símbolo, lista común y HIBP),
 * rate limit 5/min/IP y protección anti-bot.
 */

const registerSchema = z.object({
  name: z.string().min(2, "Escribe tu nombre completo").max(120),
  email: z.string().email("Correo electrónico inválido").max(160),
  password: z
    .string()
    .min(12, "La contraseña necesita al menos 12 caracteres")
    .max(128),
  phone: z.string().max(30).optional().or(z.literal("")),
  ...botFieldsSchema,
});

export async function POST(req: NextRequest) {
  try {
    const limited = await authRateGuard(req, "auth-register");
    if (limited) return limited;

    const parsed = await validateBody(req, registerSchema);
    if (!parsed.ok) return parsed.response;
    const { name, email, password, phone } = parsed.data;

    const bot = await botGuard(parsed.data, clientIp(req));
    if (!bot.ok) {
      return NextResponse.json({ error: bot.error }, { status: 400 });
    }

    const policyError = await assertPasswordUsable(password);
    if (policyError) {
      return NextResponse.json({ error: policyError }, { status: 400 });
    }

    const normalized = email.trim().toLowerCase();

    const exists = await findUserByEmail(normalized);
    if (exists) {
      return NextResponse.json(
        { error: "Ya existe una cuenta con ese correo" },
        { status: 409 }
      );
    }

    const user = await createUser({
      name,
      email: normalized,
      phone: phone?.trim() || null,
      passwordHash: hashPassword(password),
    });

    await audit({
      action: AUDIT_ACTIONS.authRegister,
      userId: user.id,
      userEmail: user.email,
      req,
    });

    /* Infraestructura de email: bienvenida + verificación de correo
     * encolada → entregada en < 30 s (worker tick 5 s, criterio de
     * aceptación). El email no puede romper el registro. */
    notifyWelcome(user.id, user.email, user.name);

    await setSessionCookie(user.id);
    return NextResponse.json({
      ok: true,
      user: publicUser({ ...user }),
    });
  } catch (error) {
    console.error("POST /api/auth/register error:", error);
    return NextResponse.json(
      { error: "No se pudo crear la cuenta" },
      { status: 500 }
    );
  }
}
