"use client";

import { useEffect } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { healOnce, isChunkFailure } from "@/lib/dynamic-retry";

/**
 * AUDITORÍA A7 — límite de error de ruta con recuperación.
 * Caso especial: la pestaña quedó con un bundle viejo (el servidor de
 * desarrollo se reinició) y al navegar un chunk ya no coincide
 * ("...module factory is not available"). El sitio está sano — solo hay
 * que recargar una vez con el bundle nuevo. En ese caso mostramos
 * "Actualizando la tienda…" y autorreparamos; para errores reales queda
 * el motivo y el botón "Reintentar" (reset descarta el error y vuelve a
 * renderizar el segmento) en lugar de una pantalla rota.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const healing = isChunkFailure(error);

  useEffect(() => {
    // Telemetría: Sentry + ring buffer (src/lib/monitoring)
    void fetch("/api/analytics/event", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "route_error",
        props: { message: error.message.slice(0, 180), digest: error.digest ?? "" },
      }),
    }).catch(() => {});
    // Sesión vieja: recarga única (guard con TTL de 30 s en dynamic-retry)
    if (healing) healOnce();
  }, [error, healing]);

  if (healing) {
    return (
      <div
        role="alert"
        className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-6 text-center"
      >
        <Loader2 className="h-8 w-8 animate-spin text-gold-deep" aria-hidden />
        <h1 className="mt-4 font-serif text-2xl italic text-ink">
          Actualizando la tienda…
        </h1>
        <p className="mt-2 text-[13px] text-muted-foreground">
          Detectamos que tu sesión quedó desactualizada. Estamos recargando
          la página; no pierdes el carrito ni tu lista de deseos.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="focusable mt-6 h-11 rounded-full bg-ink px-6 text-[13px] font-medium text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          Recargar ahora
        </button>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-6 text-center"
    >
      <AlertTriangle className="h-10 w-10 text-gold-deep" aria-hidden />
      <h1 className="mt-4 font-serif text-2xl italic text-ink">
        Algo salió mal
      </h1>
      <p className="mt-2 text-[13px] text-muted-foreground">
        No pudimos mostrar esta página. Puedes reintentarlo o volver al
        inicio en unos minutos.
      </p>
      <div className="mt-6 flex gap-3">
        <button
          onClick={reset}
          className="focusable h-11 rounded-full bg-ink px-6 text-[13px] font-medium text-white transition-transform hover:scale-[1.02] active:scale-[0.98]"
        >
          Reintentar
        </button>
        <a
          href="/"
          className="focusable h-11 rounded-full border border-ink/15 bg-white px-6 text-[13px] font-medium text-ink transition-colors hover:border-gold"
        >
          Ir al inicio
        </a>
      </div>
    </div>
  );
}
