import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findUserByEmail, getUserRoleIds, updateUserSecurity } from "@/lib/data";
import {
  publicUser,
  setPreauthCookie,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { authRateGuard } from "@/lib/admin-guard";
import { botFieldsSchema, validateBody } from "@/lib/validation";
import { botGuard } from "@/lib/captcha";
import { decryptSecret, encryptSecret, generateTotpSecret, totpUri } from "@/lib/totp";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";
import { clientIp } from "@/lib/rate-limit";
import { cacheGet, cacheIncrWindow, cacheSet } from "@/lib/cache";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/login — inicio de sesión con capas de seguridad:
 * rate limit 5/min/IP · anti-bot (honeypot/Turnstile) · ACCOUNT LOCKOUT
 * (AUDITORÍA B11: 10 fallos en 15 min → bloqueo 30 min, con auditoría de
 * TODOS los fallos, no solo privilegiados) · 2FA obligatoria para el
 * personal con privilegios (ADMIN/SUPERADMIN y roles RBAC
 * superadmin/admin — enrolamiento forzado si aún no la tiene) · auditoría.
 */

const loginSchema = z.object({
  email: z.string().email("Correo electrónico inválido").max(160),
  password: z.string().min(1, "Escribe tu contraseña").max(128),
  ...botFieldsSchema,
});

/* ---------- Account lockout (B11) ---------- */
const LOCKOUT_AFTER_FAILURES = 10;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // ventana de conteo de fallos
const LOCKOUT_DURATION_MS = 30 * 60 * 1000; // bloqueo efectivo

type LockState = { until: number };

async function readLockout(uid: string): Promise<LockState | null> {
  try {
    return await cacheGet<LockState>("ratelimit", `lockout:${uid}`);
  } catch {
    return null;
  }
}

async function registerFailure(uid: string): Promise<void> {
  try {
    const { count } = await cacheIncrWindow(
      "ratelimit",
      `login-fails:${uid}`,
      LOCKOUT_WINDOW_MS
    );
    if (count >= LOCKOUT_AFTER_FAILURES) {
      await cacheSet(
        "ratelimit",
        `lockout:${uid}`,
        { until: Date.now() + LOCKOUT_DURATION_MS } satisfies LockState,
        LOCKOUT_DURATION_MS
      );
    }
  } catch {
    // fail-open: si la caché no responde no bloqueamos legítimos
  }
}

async function clearFailures(uid: string): Promise<void> {
  try {
    await cacheSet("ratelimit", `login-fails:${uid}`, 0, 60_000);
  } catch {
    /* no-op */
  }
}

export async function POST(req: NextRequest) {
  try {
    const limited = await authRateGuard(req, "auth-login");
    if (limited) return limited;

    const parsed = await validateBody(req, loginSchema);
    if (!parsed.ok) return parsed.response;
    const { email, password } = parsed.data;

    const bot = await botGuard(parsed.data, clientIp(req));
    if (!bot.ok) {
      return NextResponse.json({ error: bot.error }, { status: 400 });
    }

    const user = await findUserByEmail(email.trim().toLowerCase());

    /* AUDITORÍA B11 — account lockout: si la cuenta acumuló los fallos
     * permitidos, se rechaza ANTES de verificar contraseña (también
     * mitiga intentos de fuerza bruta sobre cuentas existentes). */
    if (user) {
      const lock = await readLockout(user.id);
      if (lock && lock.until > Date.now()) {
        const minutes = Math.max(1, Math.ceil((lock.until - Date.now()) / 60_000));
        await audit({
          action: "auth.login_lockout",
          userId: user.id,
          userEmail: user.email,
          req,
          details: { minutosRestantes: minutes },
        });
        return NextResponse.json(
          {
            error: `Demasiados intentos fallidos. Esta cuenta está bloqueada temporalmente; espera ${minutes} minuto(s).`,
          },
          { status: 429 }
        );
      }
    }

    if (user?.blockedAt || user?.cancelledAt) {
      // Compliance LFPDPPP: cuenta bloqueada (moderación) o cancelada
      // (baja ARCO) no puede iniciar sesión ni crear nueva sesión.
      await audit({
        action: user.blockedAt ? "auth.login_blocked" : "auth.login_cancelled",
        userId: user.id,
        userEmail: user.email,
        req,
        details: {
          motivo: user.blockedReason ?? null,
          cancelada: Boolean(user.cancelledAt),
        },
      });
      return NextResponse.json(
        {
          error: user.blockedAt
            ? "Esta cuenta está bloqueada. Escríbenos a atencion@fuperfumes.com para revisarlo."
            : "Esta cuenta fue cancelada. Para reactivarla, escríbenos a atencion@fuperfumes.com dentro de los 90 días.",
        },
        { status: 403 }
      );
    }

    if (!user || !verifyPassword(password, user.passwordHash)) {
      if (user) await registerFailure(user.id);
      // Auditoría de TODO fallo contra cuenta existente (B11) + detalle
      // para privilegiadas (evita ruido de bots con correos falsos).
      if (user) {
        await audit({
          action: AUDIT_ACTIONS.authLoginFailed,
          userId: user.id,
          userEmail: user.email,
          req,
          details: { motivo: "contraseña incorrecta" },
        });
      }
      return NextResponse.json(
        { error: "Correo o contraseña incorrectos" },
        { status: 401 }
      );
    }

    await clearFailures(user.id);

    // 2FA obligatoria para cuentas privilegiadas: la columna heredada
    // (ADMIN/SUPERADMIN) o un rol RBAC de dirección (superadmin/admin).
    let privileged = user.role === "ADMIN" || user.role === "SUPERADMIN";
    if (!privileged) {
      try {
        const roleIds = await getUserRoleIds(user.id);
        privileged = roleIds.some((r) => r === "superadmin" || r === "admin");
      } catch {
        // ante fallo de RBAC, la columna heredada decide
      }
    }
    const needsTotp = user.totpEnabled || privileged;

    if (!needsTotp) {
      await setSessionCookie(user.id);
      return NextResponse.json({
        ok: true,
        user: publicUser({ ...user }),
      });
    }

    // Paso 2FA: cookie de PRE-autenticación (5 min, sin sesión).
    await setPreauthCookie(user.id);

    /* AUDITORÍA B2/B5 — tras rotar AUTH_SECRET, los secretos 2FA cifrados
     * con la clave anterior quedan indescifrables (decryptSecret → "").
     * En ese caso se RE-ALISTA en lugar de bloquear al admin para siempre. */
    const storedSecret = decryptSecret(user.totpSecret);
    if (user.totpEnabled && !storedSecret) {
      const secret = generateTotpSecret();
      await updateUserSecurity(user.id, {
        totpSecret: encryptSecret(secret),
        totpEnabled: false,
      });
      return NextResponse.json({
        ok: true,
        mfa: "setup_required",
        otpauth: totpUri(user.email, secret),
      });
    }

    if (!user.totpEnabled) {
      // Enrolamiento forzado (admin sin 2FA): genera secreto y devuelve QR.
      const secret = generateTotpSecret();
      await updateUserSecurity(user.id, {
        totpSecret: encryptSecret(secret),
        totpEnabled: false,
      });
      return NextResponse.json({
        ok: true,
        mfa: "setup_required",
        otpauth: totpUri(user.email, secret),
      });
    }

    return NextResponse.json({ ok: true, mfa: "code_required" });
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { error: "No se pudo iniciar sesión" },
      { status: 500 }
    );
  }
}
