import { NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { recordConsent, markSubscriberUnsubscribed } from "@/lib/data";
import { findEmailMessageById, recordEmailEvent } from "@/lib/emails-store";
import { clientIp, clientUserAgent, rateLimit } from "@/lib/rate-limit";
import { signingSecret } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/e/unsub?e=<b64email>&t=<hmac>[&ref=<messageId>]
 *
 * BAJA DE BOLETÍN en un clic — obligatoria en todo email de marketing
 * (CAN-SPAM §5 + GDPR Art. 7). Al confirmar:
 *  1. Escribe en `consents` (log INMUTABLE) newsletter granted=false.
 *  2. Mueve al suscriptor a RE_PERMISSION (deja de recibir marketing).
 *  3. Registra el evento `unsubscribe` en email_events (si viene ref).
 *
 * El token HMAC evita que un tercero dé de baja correos ajenos
 * modificando la URL. Nunca se requiere sesión.
 */

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function page(title: string, body: string): string {
  const PEARL = "#f7f3ec";
  const INK = "#2a1f26";
  const GOLD = "#b89968";
  const BORDER = "#e8e0d2";
  const SOFT = "#4a4148";
  const MUTED = "#8d8378";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · F&U Perfumes</title></head>
<body style="margin:0;background:${PEARL};padding:40px 16px;">
<div style="max-width:460px;margin:0 auto;background:#fff;border:1px solid ${BORDER};border-radius:18px;padding:36px;">
<p style="margin:0;font-size:12px;letter-spacing:3px;color:${GOLD};font-weight:600;">F&U PERFUMES</p>
<h1 style="margin:14px 0 10px;font-family:Georgia,serif;font-size:24px;color:${INK};font-weight:400;">${title}</h1>
<div style="font-size:14px;line-height:1.7;color:${SOFT};">${body}</div>
<p style="margin-top:26px;font-size:11px;color:${MUTED};border-top:1px solid ${BORDER};padding-top:14px;">
Entrega personal · Recogida con cita · Por encargo, sin envíos · atencion@fuperfumes.com</p>
</div></body></html>`;
}

export async function GET(req: NextRequest) {
  const rl = await rateLimit(`unsub:${clientIp(req)}`, 20, 60_000);
  if (!rl.ok) {
    return new Response("Demasiadas solicitudes. Inténtalo en un minuto.", { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const e = searchParams.get("e") ?? "";
  const t = searchParams.get("t") ?? "";
  const ref = searchParams.get("ref");

  // Verificación HMAC: solo enlaces generados por nuestra plantilla
  const expected = createHmac("sha256", signingSecret())
    .update(e)
    .digest("base64url");
  if (!e || !t || !safeEqual(expected, t)) {
    return new Response(
      page("Enlace no válido", `<p>Este enlace de baja no es válido o expiró.</p><p>Si quieres darte de baja, escríbenos a <strong>atencion@fuperfumes.com</strong> y lo haremos enseguida.</p>`),
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  let email = "";
  try {
    email = Buffer.from(e, "base64url").toString("utf-8").toLowerCase();
  } catch {
    return new Response(page("Enlace no válido", "<p>Este enlace de baja no es válido.</p>"), {
      status: 400,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  try {
    // 1) Consentimiento NEGADO en el log inmutable (persistencia garantizada)
    await recordConsent({
      subject: email,
      purpose: "newsletter",
      granted: false,
      ip: clientIp(req),
      userAgent: clientUserAgent(req),
      version: "1.0",
    });

    // 2) Suscriptor deja de recibir marketing (requiere re-permisionar)
    await markSubscriberUnsubscribed(email);

    // 3) Evento de baja atribuido al email que la generó
    if (ref) {
      const msg = await findEmailMessageById(ref);
      if (msg) {
        await recordEmailEvent(
          ref,
          "unsubscribe",
          null,
          clientUserAgent(req),
          clientIp(req)
        );
      }
    }

    return new Response(
      page(
        "Baja confirmada",
        `<p>El correo <strong>${email}</strong> ha sido dado de baja del Círculo F&U con efecto inmediato.</p>
         <p>Te seguirán llegando SOLO los correos esenciales de tus pedidos
         (confirmaciones, pagos y estados de pedido), que son necesarios para
         completar tus compras.</p>
         <p style="color:#8d8378;font-size:12px;">Si fue un error o cambias de opinión, puedes volver a suscribirte desde el pie de página de fuperfumes.com en cualquier momento.</p>`
      ),
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  } catch (error) {
    console.error("[e/unsub] error:", error);
    return new Response(
      page("Algo salió mal", "<p>No pudimos procesar tu baja ahora mismo. Escríbenos a atencion@fuperfumes.com y la haremos manualmente en menos de 24 h.</p>"),
      { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
}
