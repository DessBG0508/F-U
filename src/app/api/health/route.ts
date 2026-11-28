import { NextResponse } from "next/server";
import { cacheStats, CACHE_BACKEND } from "@/lib/cache";
import { DATA_BACKEND } from "@/lib/data";
import { getRecentErrors, getCounters } from "@/lib/monitoring";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/health — healthcheck para uptime (BetterStack / UptimeRobot)
 * y panel de observabilidad.
 *
 * Devuelve: estado del proceso, latencia de DB, estadísticas de caché
 * (hit ratio settings/products — criterio > 80%), últimos errores
 * capturados y contadores de negocio. Sin PII: apto para monitores.
 */

const BOOTED_AT = Date.now();

export async function GET(req: Request) {
  const rl = await rateLimit(`health:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  const started = performance.now();
  let dbStatus = "ok";
  let dbLatencyMs: number | null = null;
  try {
    if (DATA_BACKEND === "postgres") {
      const { pgQuery } = await import("@/lib/pg");
      await pgQuery("select 1");
    } else {
      const { db } = await import("@/lib/db");
      await db.$queryRaw`select 1`;
    }
    dbLatencyMs = Math.round((performance.now() - started) * 100) / 100;
  } catch (error) {
    dbStatus = "error";
    console.error("[health] DB check falló:", error);
  }

  const stats = cacheStats();
  const mem = process.memoryUsage();

  return NextResponse.json(
    {
      ok: dbStatus === "ok",
      uptimeSec: Math.round((Date.now() - BOOTED_AT) / 1000),
      backend: DATA_BACKEND,
      db: { status: dbStatus, latencyMs: dbLatencyMs },
      cache: {
        backend: CACHE_BACKEND,
        entries: stats.entriesMemory,
        overall: stats.overall,
        namespaces: stats.namespaces,
      },
      monitoring: {
        recentErrors: getRecentErrors().slice(-5),
        errorsCount: getRecentErrors().length,
        counters: getCounters(),
      },
      process: {
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        node: process.version,
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: dbStatus === "ok" ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
