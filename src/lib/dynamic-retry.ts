"use client";

/* =====================================================================
 * AUTO-REPARACIÓN DE SESIÓN VIEJA (chunks muertos)
 * Síntoma: tras reiniciar el servidor de desarrollo, una pestaña que
 * NO se recargó sigue corriendo el bundle viejo. Los imports dinámicos
 * (overlays: carrito, wishlist, modal de producto, checkout) piden
 * chunks con hash que ya no existen → el fetch falla y el clic "no
 * hace nada" en silencio.
 * Solución en dos capas:
 *   1. `retryImport()` reintenta el import hasta 3 veces.
 *   2. Si aun así falla, recarga la página UNA sola vez (guarda en
 *      sessionStorage para nunca entrar en un bucle de recargas).
 * Uso:  dynamic(() => retryImport(() => import("./x").then(m => m.X)))
 * ===================================================================== */

const RELOAD_FLAG = "fu-chunk-heal";
/* TTL: permitimos una nueva autorreparación si pasaron ≥30 s. Así un
 * fallo de chunk en la home no bloquea el heal de la cuenta 30 min
 * después, y aun así nunca entra en un bucle de recargas. */
const HEAL_TTL_MS = 30_000;

function healOnce(): void {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_FLAG) ?? 0);
    if (last && Date.now() - last < HEAL_TTL_MS) return; // evita bucle de recargas
    sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
  } catch {
    /* modo privado: seguimos sin guard */
  }
  window.location.reload();
}

function isChunkFailure(err: unknown): boolean {
  const msg =
    typeof err === "string"
      ? err
      : err instanceof Error
        ? `${err.name} ${err.message}`
        : String(err ?? "");
  return (
    /ChunkLoadError/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /error loading chunk/i.test(msg) ||
    /Loading chunk \d+ failed/i.test(msg) ||
    /dynamically imported module/i.test(msg) ||
    /* Turbopack (dev): la pestaña corre el bundle de una build anterior
     * y al instanciar el módulo el factory ya no existe. Era el caso que
     * se colaba: "...but the module factory is not available". */
    /module factory is not available/i.test(msg) ||
    /stale browser cache/i.test(msg)
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* Exportados para los error boundaries (src/app/error.tsx y
 * global-error.tsx): si la navegación falla por chunks viejos, el
 * boundary muestra "Actualizando la tienda…" y recarga una vez. */
export { isChunkFailure, healOnce };

/** Import dinámico con reintento: 3 intentos (150ms, 400ms) y self-heal al fallo final. */
export async function retryImport<T>(
  loader: () => Promise<T>,
  attempt = 0
): Promise<T> {
  try {
    return await loader();
  } catch (err) {
    if (attempt >= 2 || !isChunkFailure(err)) {
      if (isChunkFailure(err)) healOnce();
      throw err;
    }
    await sleep(attempt === 0 ? 150 : 400);
    return retryImport(loader, attempt + 1);
  }
}

/* Oyente global: cualquier chunk error no capturado (p.ej. prefetch de
 * React) también dispara el self-heal de una sola vez. */
let listenerInstalled = false;
export function installChunkHealListener(): void {
  if (listenerInstalled || typeof window === "undefined") return;
  listenerInstalled = true;
  const onErr = (e: Event | PromiseRejectionEvent) => {
    const reason =
      "reason" in e
        ? e.reason
        : (e as ErrorEvent).error ?? (e as ErrorEvent).message;
    if (isChunkFailure(reason)) healOnce();
  };
  window.addEventListener("error", onErr);
  window.addEventListener("unhandledrejection", onErr);
}
