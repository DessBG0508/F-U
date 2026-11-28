import { NextResponse } from "next/server";
import { captureError, getRecentErrors } from "@/lib/monitoring";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/monitoring/test-error — criterio de aceptación:
 * "Sentry captura error real de prueba".
 *
 * Genera una excepción REAL, la captura por el pipeline completo
 * (Sentry si SENTRY_DSN está definido; ring buffer + audit_logs
 * "app.error" siempre) y devuelve la evidencia.
 *
 * Sin PII y rate-limited (10/min/IP).
 * AUDITORÍA L2 — en producción devuelve 404 (el pipeline se prueba en
 * staging/dev; no se expone un generador de errores al público).
 */
export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production") {
    return new Response("Not Found", { status: 404 });
  }
  const rl = await rateLimit(`test-error:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  const testError = new Error(
    `error-de-prueba monitoring · ${new Date().toISOString()} · si ves esto en Sentry/audit_logs, el pipeline de captura funciona`
  );
  testError.name = "TestPipelineError";

  const captured = await captureError(
    testError,
    { endpoint: "/api/monitoring/test-error", criterio: "Sentry captura error real de prueba" },
    req
  );

  return NextResponse.json({
    ok: true,
    captured: {
      at: captured.at,
      name: captured.name,
      message: captured.message,
      channel: captured.channel, // "sentry" con DSN configurado; "local" sin él
      ctx: captured.ctx,
    },
    sentryConfigured: Boolean(process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN),
    ringBufferSize: getRecentErrors().length,
    hint:
      "Con SENTRY_DSN configurado el error aparece en el dashboard de Sentry en segundos; sin DSN queda en audit_logs (action app.error) y en /api/health.",
  });
}
