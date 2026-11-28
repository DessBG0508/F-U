/**
 * Cifrado de PII en reposo — AUDITORÍA B5.
 *
 * AES-256-GCM con clave derivada de AUTH_SECRET (SHA-256), igual que el
 * cifrado del secreto TOTP en src/lib/totp.ts pero con formato versionado
 * "pi1.<iv>.<tag>.<ct>" para poder distinguir en disco un valor cifrado de
 * un plaintext legacy (los comprobantes legacy son data URLs "data:image/…").
 *
 *  · encryptPII: cifrado determinista NO — IV aleatorio por valor.
 *  · decryptPII: tolerante a plaintext legacy (devuelve el valor tal cual),
 *    fail-closed si AUTH_SECRET falta en producción (via signingSecret).
 */

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "crypto";
import { signingSecret } from "@/lib/auth";

const PREFIX = "pi1.";

function encryptionKey(): Buffer {
  return createHash("sha256").update(signingSecret()).digest();
}

/** Cifra un valor PII → "pi1.<iv>.<tag>.<ct>" en base64url. */
export function encryptPII(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return (
    PREFIX +
    [
      iv.toString("base64url"),
      tag.toString("base64url"),
      ct.toString("base64url"),
    ].join(".")
  );
}

/** ¿Está cifrado este valor en reposo? */
export function isEncryptedPII(stored: string | null | undefined): boolean {
  return typeof stored === "string" && stored.startsWith(PREFIX);
}

/**
 * Descifra un valor PII. Si no está cifrado (legacy plaintext) lo devuelve
 * tal cual para migración transparente; "" si el descifrado falla.
 */
export function decryptPII(stored: string | null | undefined): string {
  if (!stored) return "";
  if (!isEncryptedPII(stored)) return stored;
  const [, ivB64, tagB64, ctB64] = stored.split(".");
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
