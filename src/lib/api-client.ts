"use client";

/**
 * Wrapper de fetch del lado cliente para F&U Perfumes.
 *
 * - Añade automáticamente la cabecera CSRF (`x-csrf-token`) a todas las
 *   peticiones mutantes, obteniendo antes el token de GET /api/auth/csrf.
 * - Si el servidor responde 403 CSRF (token expirado), renueva el token
 *   y reintenta UNA vez de forma transparente.
 *
 * Toda petición mutante del sitio debe usar `apiFetch` en lugar de `fetch`.
 */

const CSRF_COOKIE = "fu_csrf";
const CSRF_HEADER = "x-csrf-token";
const ANON_SID_KEY = "fu_anon_sid";

/** sessionId anónimo (localStorage) — viaja en el header x-fu-anon-sid
 * para atribuir eventos del funnel sin cookies de terceros (LFPDPPP). */
export function anonSessionId(): string {
  try {
    let sid = localStorage.getItem(ANON_SID_KEY);
    if (!sid || sid.length < 8) {
      sid = `anon-${crypto.randomUUID().slice(0, 16)}`;
      localStorage.setItem(ANON_SID_KEY, sid);
    }
    return sid;
  } catch {
    return "anon-unknown";
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const value = part.trim();
    if (value.startsWith(prefix)) {
      return decodeURIComponent(value.slice(prefix.length));
    }
  }
  return null;
}

async function ensureCsrfToken(force = false): Promise<string> {
  if (!force) {
    const existing = readCookie(CSRF_COOKIE);
    if (existing) return existing;
  }
  try {
    await fetch("/api/auth/csrf", { cache: "no-store", credentials: "same-origin" });
  } catch {
    /* sin red: seguimos y el servidor responderá 403 CSRF */
  }
  return readCookie(CSRF_COOKIE) ?? "";
}

export type ApiInit = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  keepalive?: boolean; // eventos de analytics que sobreviven al cierre de pestaña
};

export async function apiFetch(url: string, init: ApiInit = {}): Promise<Response> {
  const method = init.method ?? (init.body !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = { ...(init.headers ?? {}) };

  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  // sessionId anónimo para analytics first-party (sin PII)
  if (method !== "GET" && !headers["x-fu-anon-sid"]) {
    headers["x-fu-anon-sid"] = anonSessionId();
  }

  let token = "";
  if (method !== "GET") {
    token = await ensureCsrfToken();
    if (token) headers[CSRF_HEADER] = token;
  }

  let res = await fetch(url, {
    method,
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: "same-origin",
    cache: "no-store",
    keepalive: init.keepalive ?? false,
  });

  // Token CSRF caducado → renovar y reintentar una sola vez.
  if (res.status === 403 && method !== "GET") {
    try {
      const clone = res.clone().json();
      const payload = (await Promise.race([clone, Promise.resolve(null)])) as
        | { error?: string }
        | null;
      if (payload?.error === "CSRF") {
        headers[CSRF_HEADER] = await ensureCsrfToken(true);
        res = await fetch(url, {
          method,
          headers,
          body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
          credentials: "same-origin",
          cache: "no-store",
        });
      }
    } catch {
      /* respuesta 403 sin JSON: no reintentamos */
    }
  }

  return res;
}

/** Payload anti-bot que los formularios deben enviar junto al body. */
export function botFields(
  honeypot: string,
  formStartedAt: number
): { hp: string; ft: number } {
  return { hp: honeypot, ft: Date.now() - formStartedAt };
}
