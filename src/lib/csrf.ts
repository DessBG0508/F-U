/**
 * Protección CSRF — doble envío (double-submit cookie) + verificación de
 * origen. La política se aplica en src/proxy.ts para TODAS las rutas
 * mutantes de /api/* (POST · PUT · PATCH · DELETE):
 *
 *  1. Cookie legible `fu_csrf` (la emite GET /api/auth/csrf).
 *  2. Cabecera `x-csrf-token` con el MISMO valor, enviada por el cliente
 *     (wrapper apiFetch en src/lib/api-client.ts).
 *  3. Si el navegador envía `Origin`, debe coincidir con el host.
 */

export const CSRF_COOKIE = "fu_csrf";
export const CSRF_HEADER = "x-csrf-token";

/** Lee una cookie desde la cabecera `Cookie` cruda (compatible con Edge). */
export function readCookie(
  cookieHeader: string | null,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(";")) {
    const value = part.trim();
    if (value.startsWith(prefix)) {
      return decodeURIComponent(value.slice(prefix.length));
    }
  }
  return null;
}
