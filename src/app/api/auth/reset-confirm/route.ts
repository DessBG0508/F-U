import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createHash } from "crypto";
import { consumePasswordResetToken } from "@/lib/emails-store";
import { updateUserSecurity } from "@/lib/data";
import { hashPassword } from "@/lib/auth";
import { assertPasswordUsable } from "@/lib/password-policy";
import { audit } from "@/lib/audit";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { botGuard } from "@/lib/captcha";
import { botFieldsSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/reset-confirm — fija la nueva contraseña con el token
 * del email (expira en 30 min y es de UN solo uso; el hash se consume
 * atómicamente al validar).
 * AUDITORÍA B12: honeypot + time-trap + Turnstile server-side.
 */

const schema = z.object({
  token: z.string().min(10).max(200),
  password: z.string().min(12, "La contraseña necesita al menos 12 caracteres").max(128),
  ...botFieldsSchema,
});

export async function POST(req: NextRequest) {
  const rl = await rateLimit(`reset-confirm:${clientIp(req)}`, 5, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
        { status: 400 }
      );
    }

    const bot = await botGuard(parsed.data, clientIp(req));
    if (!bot.ok) {
      return NextResponse.json({ error: bot.error }, { status: 400 });
    }

    const policyError = await assertPasswordUsable(parsed.data.password);
    if (policyError) {
      return NextResponse.json({ error: policyError }, { status: 400 });
    }

    const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
    const userId = await consumePasswordResetToken(tokenHash);
    if (!userId) {
      return NextResponse.json(
        { error: "El enlace no es válido o expiró. Solicita uno nuevo." },
        { status: 400 }
      );
    }

    await updateUserSecurity(userId, { passwordHash: hashPassword(parsed.data.password) });
    await audit({
      action: "auth.password_reset_completed",
      userId,
      req,
    });

    return NextResponse.json({
      ok: true,
      message: "Contraseña actualizada. Ya puedes iniciar sesión con la nueva.",
    });
  } catch (error) {
    console.error("POST /api/auth/reset-confirm error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar la contraseña" },
      { status: 500 }
    );
  }
}
