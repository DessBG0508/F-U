/**
 * Instrumentación del CLIENTE (Next 16 · instrumentation-client.ts).
 * Sentry en browser, gated por NEXT_PUBLIC_SENTRY_DSN (sin DSN no carga).
 */
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  import("@sentry/nextjs").then(({ init }) => {
    init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
      tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
    });
  });
}

export {};
