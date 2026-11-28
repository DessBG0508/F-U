import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { markReviewHelpful } from "@/lib/catalog";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/* POST /api/reviews/[id]/helpful — incrementa el contador "me sirve". */

const bodySchema = z.object({}).loose();

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const rl = await rateLimit(`helpful:${clientIp(req)}`, 20, 60_000);
    if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

    await bodySchema.parseAsync(await req.json().catch(() => ({})));
    const { id } = await params;
    const helpfulCount = await markReviewHelpful(id);
    return NextResponse.json({ ok: true, helpfulCount });
  } catch (error) {
    console.error("POST helpful error:", error);
    return NextResponse.json(
      { error: "No se pudo registrar el voto" },
      { status: 500 }
    );
  }
}
