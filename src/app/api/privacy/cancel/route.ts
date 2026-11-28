import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, clearSessionCookie } from "@/lib/auth";
import { rateLimit, rateLimitedResponse, clientIp } from "@/lib/rate-limit";
import {
  cancelUserAccount,
  createPrivacyRequest,
  ensurePrivacySeed,
} from "@/lib/data";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { enqueueEmail } from "@/lib/mail-queue";
import { siteBaseUrl } from "@/emails";
import type { AccountCancelledVars } from "@/emails/props";

export const dynamic = "force-dynamic";

/**
 * POST /api/privacy/cancel — DERECHO ARCO DE CANCELACIÓN (LFPDPPP
 * Art. 27/28): baja de la cuenta con SOFT DELETE. La cuenta deja de
 * poder iniciar sesión de inmediato; los datos se conservan bloqueados
 * 90 días (posibilidad de retractación) y después el job de retención
 * ejecuta la anonimización definitiva (derecho al olvido).
 */
const schema = z.object({
  confirm: z.literal(true),
  motivo: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sin sesión activa" }, { status: 401 });
  }

  const rl = await rateLimit(`privacy:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const parsed = await validateBody(req, schema);
    if (!parsed.ok) return parsed.response;

    await ensurePrivacySeed();

    const primaryEmail = (process.env.ADMIN_EMAIL ?? "admin@fuperfumes.com")
      .trim()
      .toLowerCase();
    if (user.email === primaryEmail) {
      return NextResponse.json(
        { error: "La cuenta primaria de administración no puede cancelarse aquí" },
        { status: 400 }
      );
    }

    const cancelled = await cancelUserAccount(user.id);
    if (!cancelled) {
      return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
    }

    // La sesión actual muere: sid revocado + cookie borrada.
    await clearSessionCookie();

    const deadline = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    await createPrivacyRequest({
      userId: user.id,
      userEmail: user.email,
      type: "CANCEL",
      status: "RESOLVED",
      details: {
        canal: "self-service",
        motivo: parsed.data.motivo ?? null,
        anonimizacionProgramada: deadline.toISOString(),
      },
    });
    await audit({
      action: "privacy.cancel",
      userId: user.id,
      userEmail: user.email,
      req,
      details: { motivo: parsed.data.motivo ?? null, plazo90d: deadline.toISOString() },
    });

    // Confirmación por correo vía COLA (account_cancelled, React Email).
    await enqueueEmail("account_cancelled", user.email, {
      name: user.name,
      deadline: deadline.toLocaleDateString("es-MX", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    } satisfies AccountCancelledVars & Record<string, unknown> as unknown as Record<string, unknown>);

    return NextResponse.json({
      ok: true,
      message:
        "Tu cuenta ha sido cancelada. Te enviamos la confirmación por correo. " +
        "Tienes 90 días para retractarte escribiendo a atencion@fuperfumes.com.",
    });
  } catch (error) {
    console.error("POST /api/privacy/cancel error:", error);
    return NextResponse.json(
      { error: "No se pudo cancelar la cuenta" },
      { status: 500 }
    );
  }
}
