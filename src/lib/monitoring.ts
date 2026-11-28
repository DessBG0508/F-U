/**
 * MONITORING — F&U Perfumes · Escalabilidad Sephora-grade.
 *
 * Punto único de captura de errores:
 *  · Sentry (@sentry/nextjs) si SENTRY_DSN está definido — captura real
 *    verificable con GET /api/monitoring/test-error.
 *  · Siempre: ring buffer en memoria (últimos 50) + audit_logs
 *    (action "app.error") para que /admin/auditoría muestre los fallos
 *    aunque no haya DSN configurado aún.
 *
 * El init del SDK vive en instrumentation.ts / instrumentation-client.ts
 * (Next 16) y queda gated por DSN: sin variable, cero overhead.
 */

/* =====================================================================
 * RING BUFFER local — visible en /api/health y /api/monitoring/test-error
 * ===================================================================== */

export type CapturedError = {
  at: string; // ISO
  message: string;
  name: string;
  stack?: string;
  ctx?: Record<string, unknown>;
  channel: "sentry" | "local";
};

const RING_SIZE = 50;
const ring: CapturedError[] = [];

export function getRecentErrors(): CapturedError[] {
  return [...ring];
}

/* =====================================================================
 * CAPTURA
 * ===================================================================== */

let auditSeq = 0;

export async function captureError(
  error: unknown,
  ctx?: Record<string, unknown>,
  req?: Request
): Promise<CapturedError> {
  const err = error instanceof Error ? error : new Error(String(error));
  const message = err.message.slice(0, 500);

  /* ¿Telemetría de rendimiento (slow-query)? No es un error de la app:
   * se registra como warning, sin bitácora y sin ERROR en consola — si
   * se reportara como error, el overlay de desarrollo lo mostraba en el
   * panel "Console Error" y el usuario creía que el sitio está roto. */
  const tags = (ctx?.tags ?? ctx) as { kind?: string } | undefined;
  const isPerf = tags?.kind === "slow-query";

  // 1) Sentry si hay DSN (import dinámico: sin DSN no se carga el SDK)
  let channel: CapturedError["channel"] = "local";
  const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (dsn && !isPerf) {
    try {
      const Sentry = await import("@sentry/nextjs");
      Sentry.captureException(err, {
        extra: ctx,
        ...(req
          ? {
              request: {
                method: req.method,
                url: req.url,
                headers: Object.fromEntries(req.headers.entries()),
              },
            }
          : {}),
      });
      channel = "sentry";
    } catch (sentryError) {
      console.error("[monitoring] Sentry.captureException falló:", sentryError);
    }
  }

  const captured: CapturedError = {
    at: new Date().toISOString(),
    name: err.name,
    message,
    stack: err.stack?.split("\n").slice(0, 6).join("\n"),
    ctx,
    channel,
  };
  ring.push(captured);
  if (ring.length > RING_SIZE) ring.shift();

  // 2) Bitácora (audit_logs) — máx 1 cada 2 s para no inundar en cascada.
  // Las slow-query NO van a bitácora: escribir en una BD lenta para
  // decir que la BD va lenta solo añade carga.
  const now = Date.now();
  if (!isPerf && now - lastAuditAt > 2000) {
    lastAuditAt = now;
    try {
      const { audit } = await import("@/lib/audit");
      await audit({
        action: AUDIT_ACTION_ERROR,
        resource: err.name,
        details: { message, ctx, channel },
        req,
      });
    } catch {
      // la auditoría no debe romper la captura
    }
  }

  if (isPerf) {
    // warning, no error: el overlay de desarrollo solo arma el panel
    // "Console Error" con console.error; una slow-query no es un fallo.
    console.warn(`[monitoring:${channel}] ${err.name}: ${message}`);
  } else {
    console.error(`[monitoring:${channel}] ${err.name}: ${message}`);
  }
  return captured;
}

let lastAuditAt = 0;
export const AUDIT_ACTION_ERROR = "app.error";

/* =====================================================================
 * METRICAS LIGERAS (para /api/health)
 * ===================================================================== */

type Counters = Record<string, number>;
const counters: Counters = {};

/** Incrementa un contador de negocio (p. ej. events.tracked, cache.errors). */
export function incrCounter(name: string, by = 1): void {
  counters[name] = (counters[name] ?? 0) + by;
}

export function getCounters(): Counters {
  return { ...counters };
}
