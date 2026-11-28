import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { trackServerEvent } from "@/lib/analytics-server";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, clientIp, clientUserAgent, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/analytics/event — ingesta de eventos del funnel.
 *
 * Body: { name, props?, sessionId?, path?, referrer? }
 *  · add_to_cart / checkout_start → los dispara el cliente (store.ts,
 *    checkout-dialog) con sessionId anónimo de localStorage.
 *  · checkout_complete / newsletter_signup → server-side (orders,
 *    newsletter) — también pasan por aquí como persistencia única.
 *
 * Rate limit 120/min/IP · sin cookies de terceros · sin PII.
 */

const bodySchema = z.object({
  name: z.string().min(2).max(64).regex(/^[a-z_]+$/),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  sessionId: z.string().max(64).optional(),
  path: z.string().max(200).optional(),
  referrer: z.string().max(200).optional(),
});

export async function POST(req: NextRequest) {
  const rl = await rateLimit(`analytics:${clientIp(req)}`, 120, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const json = await req.json().catch(() => null);
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Evento inválido", issues: parsed.error.issues.slice(0, 3) },
        { status: 400 }
      );
    }

    const { name, props, sessionId, path, referrer } = parsed.data;
    // El userId real SOLO si hay sesión (enriquecimiento); el sessionId
    // anónimo lo genera el cliente — nunca se leen cookies de terceros.
    const user = await getSessionUser().catch(() => null);

    await trackServerEvent({
      name,
      props: props ?? {},
      sessionId: sessionId?.slice(0, 64) || `ip-${clientIp(req)}`,
      userId: user?.id ?? null,
      path: path ?? "",
      referrer: referrer ?? "",
      userAgent: clientUserAgent(req),
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/analytics/event error:", error);
    // Analytics nunca debe romper la UX: 202 silencioso en fallo interno
    return NextResponse.json({ ok: false }, { status: 202 });
  }
}
