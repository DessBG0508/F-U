import { NextRequest, NextResponse } from "next/server";
import { SEARCH_ENGINE } from "@/lib/search-index";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/* GET /api/search?q=… — motor con typo tolerance, sinónimos y facets.
   Respuesta: { ok, q, count, hits, total, facets, tookMs, engine }.
   El índice vive en memoria (cache.ts namespace "search"); el contrato
   SearchEngine permite swap a Meilisearch sin tocar el cliente. */

export async function GET(req: NextRequest) {
  try {
    const rl = await rateLimit(`search:${clientIp(req)}`, 40, 60_000);
    if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") ?? "").trim().slice(0, 80);
    if (q.length < 2) {
      return NextResponse.json({
        ok: true,
        q,
        hits: [],
        total: 0,
        facets: null,
        tookMs: 0,
        engine: "local",
      });
    }

    const result = await SEARCH_ENGINE.search(q, 12);
    return NextResponse.json({
      ok: true,
      q,
      count: result.hits.length,
      hits: result.hits,
      total: result.total,
      facets: result.facets,
      tookMs: result.tookMs,
      engine: result.engine,
    });
  } catch (error) {
    console.error("GET /api/search error:", error);
    return NextResponse.json(
      { error: "No se pudo completar la búsqueda" },
      { status: 500 }
    );
  }
}
