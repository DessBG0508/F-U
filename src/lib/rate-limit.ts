/**
 * Rate limiting deslizante — F&U Perfumes · Escalabilidad.
 *
 * Los contadores viven en la capa de caché unificada (cache.ts):
 *  · Con UPSTASH_REDIS_REST_URL/TOKEN → INCR atómico en Redis, compartido
 *    entre todas las instancias (fijo por ventana: misma cuenta para
 *    el límite aunque el tráfico rote entre nodos).
 *  · Sin Redis → contador en proceso (ventana fija, atómico en el nodo).
 *
 * Límites aplicados:
 *  - /api/auth/*      → 5 intentos / minuto / IP
 *  - /api/admin/*     → 60 peticiones / minuto / admin
 *  - /api/orders      → 10 pedidos / minuto / IP (checkout)
 *  - /api/newsletter  → 5 suscripciones / minuto / IP
 *  - /api/search      → 40 búsquedas / minuto / IP
 *  - /api/analytics   → 120 eventos / minuto / sesión
 */

import { NextResponse } from "next/server";
import { cacheIncrWindow } from "@/lib/cache";

export type RateLimitResult = {
  ok: boolean;
  retryAfterSec: number;
  remaining: number;
};

/** Cuenta 1 intento para `key` dentro de `windowMs`. Devuelve si pasó el límite. */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const { count, resetMs } = await cacheIncrWindow("ratelimit", key, windowMs);
  if (count > limit) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil(resetMs / 1000)),
      remaining: 0,
    };
  }
  return { ok: true, retryAfterSec: 0, remaining: limit - count };
}

/**
 * IP real del cliente — AUDITORÍA H5/B20.
 * Antes se tomaba la PRIMERA entrada de X-Forwarded-For, que es la que
 * controla el cliente (spoofable → bypass de todos los rate limits).
 * Ahora se prioriza X-Real-IP, que el proxy de confianza (Caddy/gateway)
 * SIEMPRE sobrescribe con remote_host; si no existe, la ÚLTIMA entrada
 * de X-Forwarded-For (la añadida por el proxy propio).
 */
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "local";
}

/** User-Agent abreviado para la bitácora de auditoría. */
export function clientUserAgent(req: Request): string {
  return (req.headers.get("user-agent") ?? "").slice(0, 250);
}

/** Respuesta 429 estándar con Retry-After. */
export function rateLimitedResponse(retryAfterSec: number): NextResponse {
  return NextResponse.json(
    {
      error: `Demasiadas solicitudes. Espera ${retryAfterSec} segundos e inténtalo de nuevo.`,
    },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSec) },
    }
  );
}
