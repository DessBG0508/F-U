import type { NextConfig } from "next";

/**
 * Cabeceras de seguridad estáticas (aplican a todas las rutas).
 * La CSP con nonce por petición se emite desde src/proxy.ts.
 *
 * Escalabilidad Sephora-grade:
 *  · /_next/static → Cache-Control inmutable de 1 año SOLO en producción
 *    (assets con hash en el nombre: el CDN de Cloudflare/Vercel los pina
 *    sin revalidar).
 *  · /uploads y /products → caché larga en producción; los nombres de
 *    archivo subidos son únicos por contenido (Date+uuid).
 *  · Imágenes del optimizer en AVIF + WebP según soporte del browser.
 *
 * Importante (dev): los Cache-Control agresivos sobre /_next/static y
 * /_next/image NO se aplican en desarrollo. Turbopack necesita controlar
 * esas cabeceras para revalidar chunks; sobrescribirlas con "immutable"
 * hace que el navegador sirva chunks obsoletos tras reiniciar el dev
 * server → error "module factory is not available".
 *
 * Nota X-Frame-Options: SAMEORIGIN durante desarrollo (el panel de
 * vista previa embebe la app). Antes del lanzamiento público, si no
 * se necesita embeber el sitio en ningún panel, cambiar a "DENY" y
 * frame-ancestors a "none" — ver SECURITY.md §Cabeceras.
 */
const isProd = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  /* DESPLIEGUE — standalone SOLO para auto-hospedaje en VM (server.js).
   * En Vercel (env VERCEL=1 siempre presente en sus builds) se omite:
   * Vercel no genera .next/standalone y el `cp` del script legacy rompía
   * el deploy con BUILD_UTILS_SPAWN_1 tras un next build exitoso. */
  output: process.env.VERCEL ? undefined : "standalone",
  /* DESPLIEGUE VERCEL — imprescindible: el CA raíz de Supabase se lee con
   * readFileSync() usando una ruta tomada de .env (PG_SSL_CA_FILE), y el
   * file-tracing de Next NO puede detectar lecturas con path dinámico.
   * Sin esta inclusión, el bundle serverless de /var/task no lleva el
   * .crt → buildSslConfig() cae al fallback sin CA → el handshake TLS
   * contra el pooler (cadena "self signed" para Node) RECHAZA la
   * conexión → toda la DB inaccesible en producción. */
  outputFileTracingIncludes: {
    "/**": ["./supabase/ca-root-cert.crt"],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  poweredByHeader: false,
  compress: true,

  /* Sin el botón flotante "N" de Next.js DevTools: en un sitio público
   * (fuperfumes.com sirve este proceso) el indicador confunde a los
   * clientes — "¿y este que se supone que es?". Los errores siguen
   * visibles en la terminal y en dev.log. */
  devIndicators: false,

  /* El navegador de verificación (agent-browser) entra por 127.0.0.1:
   * sin esto, el websocket HMR de dev se bloquea por cross-origin. */
  allowedDevOrigins: ["127.0.0.1", "localhost"],

  /* Imágenes: AVIF primero (≈30% más ligero), WebP fallback.
   * El optimizer de Next transforma on-the-fly (CDN-ready: Cloudflare
   * o Vercel Edge cachean /_next/image por URL+Accept). */
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 480, 640, 750, 828, 1080, 1200, 1920],
    imageSizes: [64, 96, 128, 200, 256, 384, 600],
    minimumCacheTTL: 60 * 60 * 24 * 30, // 30 días
  },

  async headers() {
    const rules: { source: string; headers: { key: string; value: string }[] }[] = [
      {
        /* Seguridad en todas las rutas (sin tocar Cache-Control). */
        source: "/:path*",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            /* AUDITORÍA B17: DENY en producción (sin embebido, anti
             * clickjacking). En dev/preview se mantiene SAMEORIGIN
             * porque el panel embebe la app. La CSP del proxy añade
             * frame-ancestors 'none' en producción (doble defensa). */
            key: "X-Frame-Options",
            value: isProd ? "DENY" : "SAMEORIGIN",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "geolocation=(), microphone=(), camera=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
      {
        /* Health y APIs nunca se cachean por CDN/proxy. */
        source: "/api/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, max-age=0",
          },
        ],
      },
    ];

    if (isProd) {
      /* Cabeceras de caché de assets solo en producción (ver nota arriba). */
      rules.push(
        {
          /* Assets con hash → inmutables 1 año (LCP estable, CDN hit). */
          source: "/_next/static/:path*",
          headers: [
            {
              key: "Cache-Control",
              value: "public, max-age=31536000, immutable",
            },
          ],
        },
        {
          /* Imágenes subidas (nombre único por timestamp+uuid) → 1 año. */
          source: "/uploads/:path*",
          headers: [
            {
              key: "Cache-Control",
              value: "public, max-age=31536000, immutable",
            },
          ],
        },
        {
          /* Imágenes estáticas del catálogo → 30 días revalidables. */
          source: "/products/:path*",
          headers: [
            {
              key: "Cache-Control",
              value: "public, max-age=2592000, stale-while-revalidate=86400",
            },
          ],
        },
        {
          /* Respuestas del optimizer (AVIF/WebP) → 30 días. */
          source: "/_next/image/:path*",
          headers: [
            {
              key: "Cache-Control",
              value: "public, max-age=2592000, stale-while-revalidate=86400",
            },
          ],
        },
      );
    }

    return rules;
  },
};

export default nextConfig;
