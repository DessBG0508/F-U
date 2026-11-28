import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, rateLimitedResponse, clientIp, clientUserAgent } from "@/lib/rate-limit";
import {
  recordConsent,
  getLatestConsents,
  createPrivacyRequest,
  ensurePrivacySeed,
} from "@/lib/data";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { notifyArcoRequest } from "@/lib/mail-notify";

export const dynamic = "force-dynamic";

/**
 * POST /api/privacy/oppose — DERECHO ARCO DE OPOSICIÓN (LFPDPPP
 * Art. 27/28): opt-out del tratamiento de marketing. Registra el
 * consentimiento `marketing: false` en el log inmutable y la solicitud
 * en privacy_requests.
 */
const schema = z.object({
  marketing: z.boolean().optional(), // false = oponerse; true = re-autorizar
  newsletter: z.boolean().optional(),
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
    const marketing = parsed.data.marketing ?? false;
    const newsletter = parsed.data.newsletter ?? marketing;

    await ensurePrivacySeed();
    const ip = clientIp(req);
    const ua = clientUserAgent(req);

    if (parsed.data.marketing !== undefined) {
      await recordConsent({
        userId: user.id,
        subject: user.email,
        purpose: "marketing",
        granted: marketing,
        ip,
        userAgent: ua,
      });
    }
    if (parsed.data.newsletter !== undefined) {
      await recordConsent({
        userId: user.id,
        subject: user.email,
        purpose: "newsletter",
        granted: newsletter,
        ip,
        userAgent: ua,
      });
    }

    await createPrivacyRequest({
      userId: user.id,
      userEmail: user.email,
      type: "OPPOSE",
      status: "RESOLVED",
      details: {
        canal: "self-service",
        marketing: parsed.data.marketing ?? null,
        newsletter: parsed.data.newsletter ?? null,
      },
    });
    await audit({
      action: "privacy.oppose",
      userId: user.id,
      userEmail: user.email,
      req,
      details: { marketing, newsletter },
    });

    /* Confirmación ARCO por correo vía cola (criterio: <60 s) */
    notifyArcoRequest(user.email, user.name, "OPPOSE");

    return NextResponse.json({
      ok: true,
      consents: (await getLatestConsents(user.id)).map((c) => ({
        purpose: c.purpose,
        granted: c.granted,
        at: c.createdAt,
      })),
    });
  } catch (error) {
    console.error("POST /api/privacy/oppose error:", error);
    return NextResponse.json(
      { error: "No se pudo registrar tu oposición" },
      { status: 500 }
    );
  }
}
