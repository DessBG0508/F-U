/**
 * 2FA (TOTP) para F&U Perfumes — basado en otplib v13.
 *
 * El secreto se guarda CIFRADO con AES-256-GCM usando una clave derivada
 * de AUTH_SECRET. Sin AUTH_SECRET válido, el secreto no puede leerse.
 *
 * Flujo forzado para ADMIN:
 *  1. Login con contraseña correcta → el servidor genera el secreto y
 *     responde mfa:"setup_required" con la URI otpauth (+ QR en el UI).
 *  2. El admin lo escanea con su app autenticadora y envía el código.
 *  3. POST /api/auth/2fa/verify → activa el 2FA y emite la sesión.
 * Sin ese paso NO se emite cookie de sesión para cuentas ADMIN.
 */

import {
  generateSecret as otplibGenerateSecret,
  generateSync,
  generateURI,
  verifySync,
} from "otplib";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "crypto";
import { signingSecret } from "@/lib/auth";

const ISSUER = "F&U Perfumes";
const TOTP_WINDOW = 1; // tolerancia ±1 paso (30 s) por desfase de reloj

/* ---------- Cifrado del secreto en reposo ---------- */

function encryptionKey(): Buffer {
  return createHash("sha256").update(signingSecret()).digest();
}

/** AES-256-GCM → "iv.tag.ct" en base64url. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString("base64url"),
    tag.toString("base64url"),
    ct.toString("base64url"),
  ].join(".");
}

/** Inverso de encryptSecret; devuelve "" si no se puede descifrar. */
export function decryptSecret(stored: string | null): string {
  if (!stored) return "";
  const [ivB64, tagB64, ctB64] = stored.split(".");
  if (!ivB64 || !tagB64 || !ctB64) return "";
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivB64, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(ctB64, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}

/* ---------- Operaciones TOTP ---------- */

/** Secreto nuevo en Base32, compatible con Google Authenticator y similares. */
export function generateTotpSecret(): string {
  return otplibGenerateSecret();
}

/** URI otpauth:// para apps autenticadoras. */
export function totpUri(email: string, secret: string): string {
  return generateURI({ issuer: ISSUER, label: email, secret });
}

/** Verifica un código de 6 dígitos con tolerancia de ±1 paso (30 s). */
export function verifyTotpCode(secret: string, token: string): boolean {
  const clean = token.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  try {
    const result = verifySync({
      secret,
      token: clean,
      epochTolerance: TOTP_WINDOW,
    });
    return result.valid === true;
  } catch {
    return false;
  }
}

/** Código vigente (solo utilidad operativa: scripts/totp-code.ts). */
export function currentTotpCode(secret: string): string {
  return generateSync({ secret });
}
