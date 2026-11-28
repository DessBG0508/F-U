/**
 * Instrumentación del SERVIDOR (Next 16 · instrumentation.ts).
 *
 * 1) Sentry se inicializa SOLO si SENTRY_DSN está definido — sin DSN el
 *    despliegue no carga el SDK (cero overhead en desarrollo/sandbox).
 *    Configurar en .env de producción:
 *      SENTRY_DSN=https://…@o….ingest.sentry.io/…
 *      NEXT_PUBLIC_SENTRY_DSN=(el mismo, para el cliente)
 *      SENTRY_ENVIRONMENT=production
 *
 * 2) WARM-UP DE PRIMERA CARGA — RENDIMIENTO:
 *    Sin esto, el PRIMER visitante después de cada arranque paga en frío:
 *     · handshake TLS + auth del pooler de Supabase (us-west-2,
 *       ~1.1-1.5 s por conexión desde el sandbox)
 *     · las queries base del layout (site_settings, payment_methods,
 *       banners) y del catálogo — a la vez y sin caché.
 *    register() dispara en background las mismas lecturas que pide la
 *    home: al terminar, todo vive en caché (getOrSet + unstable_cache) y
 *    la primera visita real renderiza al instante.
 *    Los errores se tragan a propósito: el warm-up nunca tumba el
 *    arranque; si la DB no responde, los requests lo reintentan (A7).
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

  /* Warm-up solo en runtime nodejs (no en edge). */
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const [{ getSettings, listActiveBanners, listActivePaymentAccounts }, { getCatalogProducts }] =
      await Promise.all([import("@/lib/data"), import("@/lib/catalog")]);

    const started = Date.now();
    const jobs: [string, () => Promise<unknown>][] = [
      ["settings", () => getSettings()],
      ["banners", () => listActiveBanners()],
      ["payment-accounts", () => listActivePaymentAccounts()],
      ["catalog", () => getCatalogProducts()],
    ];
    void Promise.all(
      jobs.map(async ([name, run]) => {
        try {
          await run();
          console.log(`[warmup] ${name} ok (${Date.now() - started}ms)`);
        } catch (error) {
          console.warn(
            `[warmup] ${name} falló (se reintentará on-demand):`,
            error instanceof Error ? error.message : error
          );
        }
      })
    );
  } catch (error) {
    console.warn("[warmup] no se pudo cargar la capa de datos:", error);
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
