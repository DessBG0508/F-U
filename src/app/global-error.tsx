"use client";

import { useEffect } from "react";
import { healOnce, isChunkFailure } from "@/lib/dynamic-retry";

/**
 * AUDITORÍA A7 — global-error: último recurso si el layout raíz falla.
 * Debe traer su propio <html>/<body> (no hereda el layout).
 * Si el fallo es de chunks viejos (sesión anterior al reinicio del
 * servidor), autorreparamos recargando una vez.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (isChunkFailure(error)) healOnce();
  }, [error]);

  return (
    <html lang="es-MX">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f7f3ec",
          color: "#2a1f26",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div role="alert" style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 24, fontStyle: "italic", fontWeight: 500 }}>
            Error inesperado
          </h1>
          <p style={{ fontSize: 13, opacity: 0.7, maxWidth: 380, margin: "8px auto 0" }}>
            {error.digest
              ? `Referencia: ${error.digest}`
              : "No pudimos cargar la tienda."}
          </p>
          <button
            onClick={reset}
            style={{
              marginTop: 20,
              height: 44,
              padding: "0 24px",
              borderRadius: 999,
              border: "none",
              background: "#2a1f26",
              color: "#fff",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            Reintentar
          </button>
        </div>
      </body>
    </html>
  );
}
