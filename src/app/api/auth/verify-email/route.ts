import { NextRequest } from "next/server";
import { markUserEmailVerified } from "@/lib/data";
import { consumeEmailVerification } from "@/lib/mail-notify";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/verify-email?token=… — verifica el correo del registro
 * (enlace del email `welcome`, token opaco de 24 h y un solo uso que
 * vive en caché). Marca users.email_verified_at y muestra confirmación.
 */

const INK = "#2a1f26";
const GOLD = "#b89968";
const PEARL = "#f7f3ec";
const BORDER = "#e8e0d2";
const SOFT = "#4a4148";
const MUTED = "#8d8378";

function page(title: string, body: string, tone: "ok" | "error"): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · F&U Perfumes</title></head>
<body style="margin:0;background:${PEARL};padding:40px 16px;">
<div style="max-width:460px;margin:0 auto;background:#fff;border:1px solid ${BORDER};border-radius:18px;padding:36px;">
<p style="margin:0;font-size:12px;letter-spacing:3px;color:${GOLD};font-weight:600;">F&U PERFUMES</p>
<h1 style="margin:14px 0 10px;font-family:Georgia,serif;font-size:24px;color:${tone === "ok" ? INK : "#a33a2e"};font-weight:400;">${title}</h1>
<div style="font-size:14px;line-height:1.7;color:${SOFT};">${body}</div>
<p style="margin-top:26px;"><a href="/" style="display:inline-block;background:${INK};color:${PEARL};text-decoration:none;padding:12px 26px;border-radius:999px;font-size:13px;">Ir a la tienda</a></p>
<p style="margin-top:24px;font-size:11px;color:${MUTED};border-top:1px solid ${BORDER};padding-top:14px;">
Entrega personal · Recogida con cita · Por encargo, sin envíos · atencion@fuperfumes.com</p>
</div></body></html>`;
}

export async function GET(req: NextRequest) {
  const rl = await rateLimit(`verify-email:${clientIp(req)}`, 20, 60_000);
  if (!rl.ok) {
    return new Response("Demasiadas solicitudes, espera un minuto.", { status: 429 });
  }

  const token = req.nextUrl.searchParams.get("token") ?? "";
  if (!token) {
    return new Response(page("Enlace incompleto", "<p>Falta el token de verificación.</p>", "error"), {
      status: 400,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  try {
    const uid = await consumeEmailVerification(token);
    if (!uid) {
      return new Response(
        page(
          "Enlace caducado",
          "<p>Este enlace de verificación ya fue usado o expiró (24 h). Inicia sesión en <a href=\"/cuenta\">tu cuenta</a> y te enviaremos uno nuevo si hace falta.</p>",
          "error"
        ),
        { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }
    const ok = await markUserEmailVerified(uid);
    return new Response(
      page(
        ok ? "Correo verificado" : "No se pudo verificar",
        ok
          ? "<p>¡Gracias! Tu correo quedó confirmado y tu cuenta totalmente activa.</p>"
          : "<p>No encontramos la cuenta asociada al enlace.</p>",
        ok ? "ok" : "error"
      ),
      { status: ok ? 200 : 404, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  } catch (error) {
    console.error("GET /api/auth/verify-email error:", error);
    return new Response(page("Algo salió mal", "<p>Inténtalo de nuevo en unos minutos.</p>", "error"), {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
}
