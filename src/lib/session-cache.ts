/**
 * Store de SESIONES cacheado — F&U Perfumes · Escalabilidad.
 *
 * El cookie sigue siendo un token firmado (HMAC) con `sid`, pero el
 * estado vivo de la sesión ya no se resuelve contra la DB en cada
 * petición: vive en la capa de caché (Redis Upstash compartido entre
 * instancias, o memoria local).
 *
 *  · sid → "alive"  { uid }            TTL 2 min (revalida contra DB)
 *  · sid → "revoked"                    hasta la expiración de la sesión
 *  · uid → snapshot de usuario          TTL 2 min (perfil/rol/bloqueos)
 *
 * Revocación: `logout` escribe el marcador EN CACHÉ Y EN DB — con Redis
 * el cierre de sesión es inmediato en todas las instancias; sin Redis
 * el peor caso es ≤ TTL.session (2 min) hasta el revalidado.
 * La DB sigue siendo la fuente de verdad (fallback en cada miss).
 */

import { CACHE_TTL, cacheDel, cacheGet, cacheSet } from "@/lib/cache";
import type { SessionUser } from "@/lib/auth";

type AliveEntry = { uid: string; exp: number };
type RevokedEntry = { exp: number };

/** Snapshot mínimo del usuario que la sesión necesita en caliente. */
export type CachedUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  totpEnabled: boolean;
  blockedAt: string | null;
  cancelledAt: string | null;
};

/* ---------- sid → estado de sesión ---------- */

export async function storeSession(
  sid: string,
  uid: string,
  expMs: number
): Promise<void> {
  const ttl = Math.min(CACHE_TTL.session, Math.max(60_000, expMs - Date.now()));
  await cacheSet("sessions", `s:${sid}`, { uid, exp: expMs } satisfies AliveEntry, ttl);
}

/** Devuelve "alive" | "revoked" | null (null = desconocido → DB). */
export async function readSessionState(
  sid: string
): Promise<"alive" | "revoked" | null> {
  const revoked = await cacheGet<RevokedEntry>("sessions", `r:${sid}`);
  if (revoked) return "revoked";
  const alive = await cacheGet<AliveEntry>("sessions", `s:${sid}`);
  if (alive) {
    if (alive.exp < Date.now()) return "revoked"; // expiró naturalmente
    return "alive";
  }
  return null;
}

/* ---------- uid → snapshot de usuario ---------- */

export async function cacheUser(user: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  totpEnabled: boolean;
  blockedAt?: Date | string | null;
  cancelledAt?: Date | string | null;
}): Promise<void> {
  const snap: CachedUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    totpEnabled: user.totpEnabled,
    blockedAt: user.blockedAt ? new Date(user.blockedAt).toISOString() : null,
    cancelledAt: user.cancelledAt ? new Date(user.cancelledAt).toISOString() : null,
  };
  await cacheSet("sessions", `u:${user.id}`, snap, CACHE_TTL.session);
}

export async function readUserCached(uid: string): Promise<CachedUser | null> {
  return cacheGet<CachedUser>("sessions", `u:${uid}`);
}

/** Llamar tras CUALQUIER mutación de usuario (perfil, rol, bloqueo, ARCO). */
export async function invalidateUser(uid: string): Promise<void> {
  await cacheDel("sessions", `u:${uid}`);
}

/* ---------- Revocación ---------- */

/** Marca el sid como revocado en caché (la DB la escribe el llamador). */
export async function markRevoked(sid: string, expMs: number): Promise<void> {
  const ttl = Math.max(60_000, Math.min(expMs - Date.now(), CACHE_TTL.revocation));
  await cacheSet("sessions", `r:${sid}`, { exp: expMs } satisfies RevokedEntry, ttl);
}

/* ---------- Vista SessionUser desde caché (para auth.ts) ---------- */

export function cachedToSessionUser(c: CachedUser): SessionUser {
  return {
    id: c.id,
    name: c.name,
    email: c.email,
    phone: c.phone,
    role: c.role,
    totpEnabled: c.totpEnabled,
  };
}
