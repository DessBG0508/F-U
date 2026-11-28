import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, rateLimitedResponse, clientIp, clientUserAgent } from "@/lib/rate-limit";
import { recordConsent, getLatestConsents, ensurePrivacySeed } from "@/lib/data";
import { validateBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * POST /api/consent — registro INMUTABLE de consentimiento granular de
 * cookies (esenciales / analíticas / marketing). Cada decisión crea una
 * fila nueva con IP, user-agent y versión del aviso — nunca se edita.
 * Público (banner antes del login); si hay sesión, se asocia al titular.
 */
const schema = z.object({
  essential: z.literal(true), // las esenciales no se pueden rechazar
  analytics: z.boolean(),
  marketing: z.boolean(),
});

export async function POST(req: NextRequest) {
  const rl = await rateLimit(`consent:${clientIp(req)}`, 20, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const parsed = await validateBody(req, schema);
    if (!parsed.ok) return parsed.response;

    await ensurePrivacySeed();
    const user = await getSessionUser();
    const ip = clientIp(req);
    const ua = clientUserAgent(req);

    // Esenciales: se registran como otorgadas (base legal: estrictamente
    // necesarias). Analíticas y marketing: decisión del titular.
    await recordConsent({
      userId: user?.id ?? null,
      subject: user?.email ?? null,
      purpose: "essential",
      granted: true,
      ip,
      userAgent: ua,
    });
    await recordConsent({
      userId: user?.id ?? null,
      subject: user?.email ?? null,
      purpose: "analytics",
      granted: parsed.data.analytics,
      ip,
      userAgent: ua,
    });
    await recordConsent({
      userId: user?.id ?? null,
      subject: user?.email ?? null,
      purpose: "marketing",
      granted: parsed.data.marketing,
      ip,
      userAgent: ua,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/consent error:", error);
    return NextResponse.json(
      { error: "No se pudo registrar tu consentimiento" },
      { status: 500 }
    );
  }
}

/* GET /api/consent — últimos consentimientos del titular autenticado */
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sin sesión activa" }, { status: 401 });
  }
  const rl = await rateLimit(`consent:${clientIp(req)}`, 20, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const consents = await getLatestConsents(user.id);
    return NextResponse.json({
      ok: true,
      consents: consents.map((c) => ({
        purpose: c.purpose,
        granted: c.granted,
        at: c.createdAt,
        version: c.version,
      })),
    });
  } catch (error) {
    console.error("GET /api/consent error:", error);
    return NextResponse.json(
      { error: "No se pudo consultar tu consentimiento" },
      { status: 500 }
    );
  }
}
