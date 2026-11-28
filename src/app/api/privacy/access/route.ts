import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, rateLimitedResponse, clientIp } from "@/lib/rate-limit";
import { exportUserData, createPrivacyRequest, ensurePrivacySeed } from "@/lib/data";
import { audit } from "@/lib/audit";
import { notifyArcoRequest } from "@/lib/mail-notify";

export const dynamic = "force-dynamic";

/**
 * GET /api/privacy/access — DERECHO ARCO DE ACCESO (LFPDPPP Art. 27,
 * GDPR Art. 15): descarga de TODOS los datos personales del titular
 * en formato JSON. Resuelta al instante (SLA 72 h ⇢ Art. 28) y
 * registrada en privacy_requests.
 */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sin sesión activa" }, { status: 401 });
  }

  const rl = await rateLimit(`privacy:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    await ensurePrivacySeed();
    const data = await exportUserData(user.id);
    if (!data) {
      return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
    }

    await createPrivacyRequest({
      userId: user.id,
      userEmail: user.email,
      type: "ACCESS",
      status: "RESOLVED",
      details: { canal: "self-service", formato: "json" },
    });
    await audit({
      action: "privacy.access_export",
      userId: user.id,
      userEmail: user.email,
      req,
      details: { formato: "json" },
    });

    /* Confirmación ARCO por correo vía cola (criterio: <60 s) */
    notifyArcoRequest(user.email, user.name, "ACCESS");

    return NextResponse.json(data, {
      headers: {
        "Content-Disposition": `attachment; filename="fu-perfumes-datos-${user.id}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/privacy/access error:", error);
    return NextResponse.json(
      { error: "No se pudo generar la exportación" },
      { status: 500 }
    );
  }
}
