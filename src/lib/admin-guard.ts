import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import {
  clientIp,
  rateLimit,
  rateLimitedResponse,
} from "@/lib/rate-limit";

/**
 * Guardas de rate limiting y rol admin — F&U Perfumes.
 *
 *  · /api/admin/*  → 60 peticiones/min por administrador autenticado.
 *  · /api/auth/*   → 5 intentos/min por IP (login, registro, 2FA, cambios).
 */

export const ADMIN_RATE_LIMIT = 60;
export const ADMIN_WINDOW_MS = 60_000;

export const AUTH_RATE_LIMIT = 5;
export const AUTH_WINDOW_MS = 60_000;

export { rateLimitedResponse };

export type AdminGuard =
  | { user: SessionUser; response?: undefined }
  | { user?: undefined; response: NextResponse };

/** Exige sesión ADMIN + rate limit de 60/min por admin. */
export async function requireAdmin(req: NextRequest): Promise<AdminGuard> {
  const user = await getSessionUser();
  if (!user) {
    return {
      response: NextResponse.json(
        { error: "Sin sesión activa" },
        { status: 401 }
      ),
    };
  }
  if (user.role !== "ADMIN") {
    return {
      response: NextResponse.json(
        { error: "Solo el administrador puede realizar esta acción" },
        { status: 403 }
      ),
    };
  }
  const rl = await rateLimit(`admin:${user.id}`, ADMIN_RATE_LIMIT, ADMIN_WINDOW_MS);
  if (!rl.ok) {
    return { response: rateLimitedResponse(rl.retryAfterSec) };
  }
  return { user };
}

/** Rate limit de 5/min por IP para flujos de autenticación. */
export async function authRateGuard(
  req: NextRequest,
  scope = "auth"
): Promise<NextResponse | null> {
  const rl = await rateLimit(`${scope}:${clientIp(req)}`, AUTH_RATE_LIMIT, AUTH_WINDOW_MS);
  if (!rl.ok) {
    return rateLimitedResponse(rl.retryAfterSec);
  }
  return null;
}
