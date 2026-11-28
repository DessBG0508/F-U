import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createPendingSubscriber } from "@/lib/data";
import { trackServerEvent } from "@/lib/analytics-server";
import { enqueueEmail } from "@/lib/mail-queue";
import { siteBaseUrl } from "@/emails";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { botFieldsSchema, validateBody } from "@/lib/validation";
import { botGuard } from "@/lib/captcha";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/* POST /api/newsletter — DOBLE OPT-IN (compliance LFPDPPP Art. 24):
   1. Registra la intención en estado PENDING con token único.
   2. Envía (o deja lista para envío) la solicitud de confirmación.
   3. Solo tras confirmar en /api/newsletter/confirm queda CONFIRMED.
   El consentimiento se registra en el log inmutable al confirmar. */

const schema = z.object({
  name: z.string().min(2, "Ingresa tu nombre").max(120),
  email: z.string().email("Ingresa un correo electrónico válido").max(160),
  ...botFieldsSchema,
});

export async function POST(req: NextRequest) {
  try {
    const rl = await rateLimit(`newsletter:${clientIp(req)}`, 5, 60_000);
    if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

    const parsed = await validateBody(req, schema);
    if (!parsed.ok) return parsed.response;
    const { name, email } = parsed.data;

    const bot = await botGuard(parsed.data, clientIp(req));
    if (!bot.ok) {
      return NextResponse.json({ error: bot.error }, { status: 400 });
    }

    const { token, alreadyConfirmed } = await createPendingSubscriber(
      name,
      email,
      "footer"
    );

    if (alreadyConfirmed) {
      return NextResponse.json({
        ok: true,
        message: "Ya estabas suscrita al Círculo F&U — ¡gracias por seguir con nosotros!",
      });
    }

    const confirmUrl = `${siteBaseUrl()}/api/newsletter/confirm?token=${token}`;

    /* Doble opt-in vía COLA DE EMAIL (newsletter_welcome, React Email):
     * snapshot + reintentos; visible y reenviable desde /admin/emails. */
    const enqueued = await enqueueEmail(
      "newsletter_welcome",
      email.trim().toLowerCase(),
      { name, confirmUrl }
    );

    /* Funnel analytics: newsletter_signup (intención; la CONFIRMADA la
     * graba /api/newsletter/confirm). Reenvío GA4/Mixpanel si hay creds. */
    void trackServerEvent({
      name: "newsletter_signup",
      props: { canal: "footer", encolado: Boolean(enqueued) },
      sessionId: req.headers.get("x-fu-anon-sid")?.slice(0, 64) || `ip-${clientIp(req)}`,
      path: "/",
      userAgent: req.headers.get("user-agent")?.slice(0, 250) ?? "",
    });

    await audit({
      action: "privacy.newsletter_requested",
      userEmail: email.trim().toLowerCase(),
      req,
      details: { canal: "footer", encolado: Boolean(enqueued) },
    });

    return NextResponse.json({
      ok: true,
      message:
        "Te enviamos un correo para confirmar tu suscripción. Revisa tu bandeja.",
    });
  } catch (error) {
    console.error("POST /api/newsletter error:", error);
    return NextResponse.json(
      { error: "No se pudo registrar tu suscripción" },
      { status: 500 }
    );
  }
}
