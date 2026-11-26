/**
 * Instrumentación del SERVIDOR (Next 16 · instrumentation.ts).
 *
 * Sentry se inicializa SOLO si SENTRY_DSN está definido — sin DSN el
 * despliegue no carga el SDK (cero overhead en desarrollo/sandbox).
 * Configurar en .env de producción:
 *   SENTRY_DSN=https://…@o….ingest.sentry.io/…
 *   NEXT_PUBLIC_SENTRY_DSN=(el mismo, para el cliente)
 *   SENTRY_ENVIRONMENT=production
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SENTRY_DSN) {
    try {
      const Sentry = await import("@sentry/nextjs");
      Sentry.init({
        dsn: process.env.SENTRY_DSN,
        environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
        tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
      });
      console.log("[instrumentation] Sentry (server) inicializado");
    } catch (error) {
      console.error("[instrumentation] Sentry init falló:", error);
    }
  }
}

/**
 * Hook de errores de request (route handlers / server components):
 * reenvía a Sentry si está activo; siempre pasa por monitoring.ts para
 * el ring buffer + audit_logs.
 */
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string; headers: Record<string, string | undefined> },
  context: unknown
): Promise<void> {
  try {
    if (process.env.SENTRY_DSN) {
      const Sentry = await import("@sentry/nextjs");
      await (
        Sentry.captureRequestError as unknown as (
          e: unknown,
          r: unknown,
          c: unknown
        ) => Promise<void>
      )(error, request, context);
    }
  } catch {
    // nunca romper el request por el hook de errores
  }
}
