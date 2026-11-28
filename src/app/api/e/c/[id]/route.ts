import { NextRequest, NextResponse } from "next/server";
import { bumpEmailMetric, findEmailMessageById, recordEmailEvent } from "@/lib/emails-store";
import { clientIp, clientUserAgent } from "@/lib/rate-limit";
import { siteBaseUrl } from "@/emails";

export const dynamic = "force-dynamic";

/**
 * GET /api/e/c/[id]?u=<url> — REDIRECCIÓN de clics (tracking).
 * Registra el evento `click` y redirige 302 a la URL original.
 * Anti open-redirect: solo se permiten URLs dentro del sitio propio.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const target = searchParams.get("u") ?? "";

  // Validación: URL absoluta dentro del dominio propio (anti open-redirect)
  const base = siteBaseUrl();
  let safeUrl = "/";
  try {
    const parsed = new URL(target);
    const origin = new URL(base).origin;
    if (parsed.origin === origin) safeUrl = parsed.pathname + parsed.search;
    else safeUrl = "/";
  } catch {
    safeUrl = "/";
  }

  try {
    const row = await findEmailMessageById(id);
    if (row) {
      await bumpEmailMetric(id, "clicks");
      await recordEmailEvent(
        id,
        "click",
        safeUrl,
        clientUserAgent(req),
        clientIp(req)
      );
    }
  } catch (error) {
    console.error("[e/c] tracking error:", error);
  }

  return NextResponse.redirect(new URL(safeUrl, base), {
    status: 302,
    headers: { "Cache-Control": "no-store" },
  });
}
