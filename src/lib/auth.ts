import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { findUserById, isSidRevoked, revokeSid } from "@/lib/data";
import {
  cacheUser,
  cachedToSessionUser,
  markRevoked,
  readSessionState,
  readUserCached,
  storeSession,
} from "@/lib/session-cache";

/**
 * Sesiones firmadas (HMAC-SHA256) — F&U Perfumes · Security hardening:
 *   · TTL de 7 días (antes 30) con RENOVACIÓN DESLIZANTE (sliding):
 *     si la cookie tiene más de 12 h de vida, las rutas autenticadas
 *     re-emiten el mismo `sid` con nueva ventana.
 *   · Cada sesión lleva un identificador `sid`; al cerrar sesión el sid
 *     se registra en revoked_tokens y deja de ser válido aunque alguien
 *     conserve una copia de la cookie.
 *   · Cookie separada de PRE-AUTENTICACIÓN (5 min) para el paso 2FA:
 *     nunca concede sesión, solo permite completar el enrolamiento.
 */

export const SESSION_COOKIE = "fu_session";
export const PREAUTH_COOKIE = "fu_preauth";

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 días
const SESSION_REFRESH_AFTER_MS = 1000 * 60 * 60 * 12; // sliding: 12 h
const PREAUTH_TTL_MS = 1000 * 60 * 5; // 5 minutos

/**
 * Secreto de firma/cifrado (AUDITORÍA B1/B2/B5 — fail-closed):
 *  · En producción NO existe fallback: si AUTH_SECRET no está definido se
 *    lanza error en tiempo de emisión/verificación en lugar de firmar con
 *    un secreto público del código fuente.
 *  · El valor anterior hardcodeado ("REDACTED-ROTATED") quedó
 *    eliminado y las secrets expuestas en el historial de git fueron
 *    rotadas (ver AUDIT-REPORT.md §B2).
 */
export function signingSecret(): string {
  const value = process.env.AUTH_SECRET?.trim();
  if (!value) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "AUTH_SECRET no definido: se rechaza firmar/cifrar en producción"
      );
    }
    // Solo desarrollo: secreto efímero por proceso, nunca hardcodeado.
    return `dev-only-${process.pid}`;
  }
  return value;
}

function secret(): string {
  return signingSecret();
}

/* ---------- Password hashing (scrypt, sin dependencias) ---------- */

/* AUDITORÍA B10 — parámetros EXPLÍCITOS de scrypt (OWASP): N=16384 (2^14),
 * r=8, p=1. Antes se confiaba en los defaults de Node (mismos valores hoy,
 * pero explícitos son auditables y blindados ante cambios upstream).
 * keyLen=64 bytes → hash final de 64 bytes igual que antes. */
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, SCRYPT_PARAMS).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64, SCRYPT_PARAMS);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

/* ---------- Firma HMAC ---------- */

type SessionPayload = { uid: string; sid: string; iat: number; exp: number };
type PreauthPayload = { uid: string; purpose: "2fa"; exp: number };

function sign(data: string): string {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function newSid(): string {
  return randomBytes(24).toString("base64url");
}

function encode(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

/* ---------- Sesión completa ---------- */

export function createSessionToken(userId: string): {
  token: string;
  sid: string;
  exp: number;
} {
  const sid = newSid();
  const now = Date.now();
  const payload: SessionPayload = {
    uid: userId,
    sid,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  return { token: encode(payload), sid, exp: payload.exp };
}

/** Re-emite la ventana de la MISMA sesión (renovación deslizante). */
export function renewSessionToken(
  uid: string,
  sid: string
): { token: string; exp: number } {
  const now = Date.now();
  const payload: SessionPayload = {
    uid,
    sid,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  return { token: encode(payload), exp: payload.exp };
}

export function readSessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  if (!safeEqual(expected, sig)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString()
    ) as SessionPayload;
    if (
      !payload.uid ||
      !payload.sid ||
      typeof payload.exp !== "number" ||
      payload.exp < Date.now()
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

/* ---------- Pre-autenticación 2FA ---------- */

export function createPreauthToken(uid: string): string {
  const payload: PreauthPayload = {
    uid,
    purpose: "2fa",
    exp: Date.now() + PREAUTH_TTL_MS,
  };
  return encode(payload);
}

export function readPreauthToken(token: string | undefined): string | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  if (!safeEqual(expected, sig)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString()
    ) as PreauthPayload;
    if (payload.purpose !== "2fa" || !payload.uid || payload.exp < Date.now()) {
      return null;
    }
    return payload.uid;
  } catch {
    return null;
  }
}

/* ---------- Helpers de sesión para route handlers ---------- */

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  totpEnabled: boolean;
};

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const payload = readSessionToken(store.get(SESSION_COOKIE)?.value);
    if (!payload) return null;

    /* Ruta caliente (escalabilidad): el estado de la sesión vive en caché
     * (Redis compartido o memoria). Solo en miss se consulta la DB y se
     * repuebla la caché para las siguientes peticiones. */
    const state = await readSessionState(payload.sid);
    if (state === "revoked") return null;

    if (state === "alive") {
      const snap = await readUserCached(payload.uid);
      if (snap) {
        // Compliance LFPDPPP: bloqueo/baja ARCO viajan en el snapshot —
        // invalidateUser() al mutar mantiene esto fresco (TTL 2 min).
        if (snap.blockedAt || snap.cancelledAt) return null;
        return cachedToSessionUser(snap);
      }
    }

    /* Ruta fría: DB como fuente de verdad. */
    if (await isSidRevoked(payload.sid)) {
      await markRevoked(payload.sid, payload.exp);
      return null;
    }
    const user = await findUserById(payload.uid);
    if (!user) return null;
    // Compliance LFPDPPP: cuentas bloqueadas (moderación) o canceladas
    // (soft delete ARCO) no conservan acceso, aunque tengan cookie vigente.
    if (user.blockedAt || user.cancelledAt) return null;

    await Promise.all([cacheUser(user), storeSession(payload.sid, payload.uid, payload.exp)]);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      totpEnabled: user.totpEnabled,
    };
  } catch {
    return null;
  }
}

/** Crea una sesión nueva (sid incluido) y fija la cookie. */
export async function setSessionCookie(userId: string): Promise<void> {
  const store = await cookies();
  const { token, sid, exp } = createSessionToken(userId);
  await storeSession(sid, userId, exp); // estado server-side de la sesión
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

/**
 * Renovación deslizante: si la sesión lleva más de 12 h desde su emisión,
 * re-emite la cookie con nueva ventana (mismo sid, sin re-login).
 * Devuelve true si se renovó. Solo debe llamarse desde route handlers.
 */
export async function maybeRefreshSession(): Promise<boolean> {
  try {
    const store = await cookies();
    const payload = readSessionToken(store.get(SESSION_COOKIE)?.value);
    if (!payload) return false;
    if (Date.now() - payload.iat < SESSION_REFRESH_AFTER_MS) return false;
    const { token, exp } = renewSessionToken(payload.uid, payload.sid);
    await storeSession(payload.sid, payload.uid, exp); // re-extendida en caché
    store.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_TTL_MS / 1000,
    });
    return true;
  } catch {
    return false;
  }
}

/** Revoca el sid actual (logout) y borra la cookie. */
export async function clearSessionCookie(): Promise<void> {
  try {
    const store = await cookies();
    const payload = readSessionToken(store.get(SESSION_COOKIE)?.value);
    if (payload) {
      await revokeSid(payload.sid, new Date(payload.exp).toISOString());
      await markRevoked(payload.sid, payload.exp); // inmediato también en caché
    }
    store.delete(SESSION_COOKIE);
  } catch {
    const store = await cookies();
    store.delete(SESSION_COOKIE);
  }
}

/* ---------- Cookie pre-auth 2FA ---------- */

export async function setPreauthCookie(uid: string): Promise<void> {
  const store = await cookies();
  store.set(PREAUTH_COOKIE, createPreauthToken(uid), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PREAUTH_TTL_MS / 1000,
  });
}

export async function readPreauthUid(): Promise<string | null> {
  try {
    const store = await cookies();
    return readPreauthToken(store.get(PREAUTH_COOKIE)?.value);
  } catch {
    return null;
  }
}

export async function clearPreauthCookie(): Promise<void> {
  const store = await cookies();
  store.delete(PREAUTH_COOKIE);
}

export function publicUser(user: SessionUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    totpEnabled: user.totpEnabled,
  };
}
