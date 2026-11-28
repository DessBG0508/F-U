import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findUserByEmail } from "@/lib/data";
import { notifyPasswordReset } from "@/lib/mail-notify";
import { randomBytes, createHash } from "crypto";
import { insertPasswordResetToken } from "@/lib/emails-store";
import { audit } from "@/lib/audit";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { botGuard } from "@/lib/captcha";
import { botFieldsSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/reset-request — solicita restablecer contraseña.
 *  · Token aleatorio de 24 bytes; en DB SOLO el SHA-256 (30 min, un uso).
 *  · Respuesta idéntica exista o no la cuenta (anti enumeración).
 *  · Rate limit 3/min/IP.
 *  · AUDITORÍA B12: honeypot + time-trap + Turnstile server-side.
 */

const RESET_TTL_MIN = 30;

const schema = z.object({
  email: z.string().email().max(160),
  ...botFieldsSchema,
});

export async function POST(req: NextRequest) {
  const rl = await rateLimit(`reset-request:${clientIp(req)}`, 3, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Ingresa un correo válido" }, { status: 400 });
    }

    const bot = await botGuard(parsed.data, clientIp(req));
    if (!bot.ok) {
      // Respuesta idéntica a la válida para no dar señal a bots.
      return NextResponse.json({
        ok: true,
        message:
          "Si la cuenta existe, te enviamos un correo con el enlace para restablecer tu contraseña (expira en 30 minutos).",
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await findUserByEmail(email).catch(() => null);

    if (user) {
      const token = randomBytes(24).toString("base64url");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await insertPasswordResetToken(user.id, tokenHash, RESET_TTL_MIN);
      notifyPasswordReset(email, user.name, token);
      await audit({
        action: "auth.password_reset_requested",
        userId: user.id,
        userEmail: email,
        req,
        details: { ttlMin: RESET_TTL_MIN },
      });
    }

    // Respuesta idéntica en ambos casos (nunca se revela si existe)
    return NextResponse.json({
      ok: true,
      message:
        "Si la cuenta existe, te enviamos un correo con el enlace para restablecer tu contraseña (expira en 30 minutos).",
    });
  } catch (error) {
    console.error("POST /api/auth/reset-request error:", error);
    return NextResponse.json(
      { error: "No se pudo procesar la solicitud" },
      { status: 500 }
    );
  }
}
