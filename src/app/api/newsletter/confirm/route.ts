import { NextRequest, NextResponse } from "next/server";
import { confirmSubscriberByToken, recordConsent } from "@/lib/data";
import { rateLimit, clientIp, rateLimitedResponse, clientUserAgent } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * GET /api/newsletter/confirm?token=… — SEGUNDO PASO del doble opt-in.
 * Confirma la suscripción y registra el consentimiento `newsletter: true`
 * en el log inmutable (con IP y user-agent). Responde con una página
 * HTML ligera de marca (el enlace llega por correo, no hay UI previa).
 */
function page(title: string, body: string, tone: "ok" | "error"): string {
  const color = tone === "ok" ? "#4f7247" : "#b3452f";
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | F&U Perfumes</title>
<style>
  body{background:#f7f3ec;margin:0;font-family:Georgia,serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
  .card{max-width:460px;background:#fff;border:1px solid #e8e0d2;border-radius:22px;padding:44px 38px;text-align:center}
  .brand{letter-spacing:3px;font-size:12px;color:#b89968;margin:0 0 14px}
  h1{font-size:22px;color:#2a1f26;margin:0 0 12px}
  p{font-size:14px;line-height:1.7;color:#4a4148;font-family:Helvetica,Arial,sans-serif;margin:0}
  .tone{color:${color};font-weight:600}
  a.btn{display:inline-block;margin-top:26px;background:#2a1f26;color:#f7f3ec;text-decoration:none;padding:12px 26px;border-radius:999px;font-size:13px;font-family:Helvetica,Arial,sans-serif}
</style></head>
<body><div class="card"><p class="brand">F&U&nbsp;PERFUMES</p><h1>${title}</h1><p>${body}</p><a class="btn" href="/">Ir a la tienda</a></div></body></html>`;
}

export async function GET(req: NextRequest) {
  const rl = await rateLimit(`newsletter-confirm:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const token = new URL(req.url).searchParams.get("token") ?? "";
    if (!token || token.length < 20) {
      return new NextResponse(
        page("Enlace no válido", "El enlace de confirmación no es válido o está incompleto.", "error"),
        { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }

    const confirmed = await confirmSubscriberByToken(token);
    if (!confirmed) {
      return new NextResponse(
        page(
          "Enlace caducado",
          "Este enlace ya fue usado o expiró. Puedes suscribirte de nuevo desde la tienda.",
          "error"
        ),
        { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }

    // Consentimiento newsletter: registro INMUTABLE con IP y UA.
    await recordConsent({
      subject: confirmed.email,
      purpose: "newsletter",
      granted: true,
      ip: clientIp(req),
      userAgent: clientUserAgent(req),
    });
    await audit({
      action: "privacy.newsletter_confirmed",
      userEmail: confirmed.email,
      req,
      details: { dobleOptIn: true },
    });

    return new NextResponse(
      page(
        "Suscripción confirmada",
        `<span class="tone">¡Bienvenido al Círculo F&U!</span> ${confirmed.name}, tu correo <strong>${confirmed.email}</strong> quedó confirmado y tu consentimiento registrado. Recibirás el boletín y las promociones de F&U.`,
        "ok"
      ),
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  } catch (error) {
    console.error("GET /api/newsletter/confirm error:", error);
    return new NextResponse(
      page("Algo salió mal", "No pudimos confirmar tu suscripción. Inténtalo de nuevo.", "error"),
      { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
}
