import { NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE, CSRF_HEADER, readCookie } from "@/lib/csrf";

/**
 * Proxy (antes middleware) de seguridad — F&U Perfumes.
 *
 * 1. CSRF en TODAS las rutas mutantes de /api/*:
 *    · Si el navegador envía `Origin`, debe coincidir con el host
 *      (defensa frente a sitios externos).
 *    · Doble envío: cabecera `x-csrf-token` === cookie `fu_csrf`.
 * 2. Content-Security-Policy por petición en las páginas.
 *
 *    HISTORIAL (fix producción 2025): antes se usaba nonce por petición
 *    + 'strict-dynamic'. Eso rompía la tienda en Vercel: la home y las
 *    categorías se PRERENDERIZAN en build (HTML estático, inmune a
 *    fallos de DB), y un nonce no puede estamparse en HTML estático —
 *    los ~19 <script> inline del payload RSC (self.__next_f.push) y la
 *    hidratación quedaban BLOQUEADOS → la app nunca arrancaba y el
 *    visitante solo veía el skeleton. Además 'strict-dynamic' hace que
 *    el navegador IGNORE la allowlist de hosts (googletagmanager,
 *    clarity, cloudflare) aunque estuviera declarada.
 *
 *    Política actual: allowlist de hosts + 'unsafe-inline' en script-src,
 *    idéntica para HTML estático y dinámico. El tradeoff (inline habilitado)
 *    se compensa con el resto de defensas (CSRF doble envío, sanitización
 *    de contenido de usuarios, RLS en Supabase y frame-ancestors 'none').
 *    Re-hardening futuro: CSP por hash o nonce + renderizado dinámico.
 *
 * Nota dev: en `next dev` se añade 'unsafe-eval' porque React Refresh y
 * HMR lo requieren.
 */

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * AUDITORÍA B18 — HTTPS forzado para el dominio público.
 * Solo aplica al host de producción (fuperfumes.com): el entorno de
 * desarrollo/preview (localhost, 127.0.0.1, panel embebido) sigue en
 * HTTP plano y no se rompe. Tras el proxy TLS (Cloudflare/Vercel/Caddy
 * con TLS), x-forwarded-proto llega "https" y no hay redirect.
 */
const PROD_HOSTS = new Set(["fuperfumes.com", "www.fuperfumes.com"]);

function httpsRedirect(req: NextRequest): NextResponse | null {
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!PROD_HOSTS.has(host)) return null;
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? "https";
  if (proto === "https") return null;
  const url = new URL(req.nextUrl.toString());
  url.protocol = "https:";
  return NextResponse.redirect(url, 308);
}

function csrfBlock(req: NextRequest): NextResponse | null {
  if (!req.nextUrl.pathname.startsWith("/api/")) return null;
  if (!MUTATING.has(req.method)) return null;

  // 1) Same-origin: si hay cabecera Origin, el host debe coincidir.
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const parsed = new URL(origin);
      const host =
        req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
      const hostName = host.split(",")[0].trim().split(":")[0];
      if (hostName && parsed.hostname !== hostName) {
        return NextResponse.json(
          { error: "Origen no permitido" },
          { status: 403 }
        );
      }
    } catch {
      /* Origin malformado: lo ignora la comprobación de token */
    }
  }

  // 2) Double-submit cookie.
  const cookieToken = readCookie(req.headers.get("cookie"), CSRF_COOKIE);
  const headerToken = req.headers.get(CSRF_HEADER);
  if (
    !cookieToken ||
    !headerToken ||
    cookieToken.length < 24 ||
    cookieToken !== headerToken
  ) {
    return NextResponse.json(
      {
        error: "CSRF",
        detail:
          "Sesión de formulario expirada. Recarga la página e inténtalo de nuevo.",
      },
      { status: 403 }
    );
  }
  return null;
}

function buildCsp(): string {
  const dev = process.env.NODE_ENV !== "production";
  /* script-src SIN nonce y SIN strict-dynamic (ver HISTORIAL arriba):
   * el HTML prerenderizado no puede llevar nonce por petición, y
   * 'strict-dynamic' desactiva la allowlist de hosts en el navegador.
   * 'unsafe-inline' + allowlist funciona igual para páginas estáticas,
   * dinámicas e ISR. */
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(dev ? ["'unsafe-eval'"] : []),
    "https://www.googletagmanager.com",
    "https://*.clarity.ms",
    "https://challenges.cloudflare.com",
  ].join(" ");
  /* AUDITORÍA B22 — endpoints de telemetría explícitos en connect-src:
   * GA4 (collect + region), Google Tag Manager, Clarity (beacons y blobs
   * de session-replay) y el proyecto Sentry (DSN ingest). Sin esto la
   * CSP estricta silenciaba GA4/Clarity/Sentry en producción. */
  const connectSrc = [
    "'self'",
    "https://challenges.cloudflare.com",
    "https://*.google-analytics.com",
    "https://*.analytics.google.com",
    "https://www.googletagmanager.com",
    "https://*.clarity.ms",
    "https://*.ingest.sentry.io",
  ];
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    /* AUDITORÍA B22 — img-src restringido: propio + storage de Supabase
     * (si se activa) + píxeles de GA4/Clarity. Ya no cualquier host https. */
    "img-src 'self' data: blob: https://*.supabase.co https://*.google-analytics.com https://*.clarity.ms",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "frame-src 'self' https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    /* AUDITORÍA B17 — en producción el sitio no debe poder embeberse
     * (clickjacking): frame-ancestors 'none'. En dev/preview se permite
     * 'self' porque el panel de vista previa embebe la app. */
    dev ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
  ].join("; ");
}

function applyCsp(): NextResponse {
  const res = NextResponse.next();
  res.headers.set("Content-Security-Policy", buildCsp());
  return res;
}

export default function proxy(req: NextRequest) {
  const redirect = httpsRedirect(req);
  if (redirect) return redirect;

  const blocked = csrfBlock(req);
  if (blocked) return blocked;

  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.next();
  }
  return applyCsp();
}

export const config = {
  // Todo lo que no sea asset estático (con extensión) ni _next/.
  matcher: ["/((?!_next/|.*\\.).*)"],
};
