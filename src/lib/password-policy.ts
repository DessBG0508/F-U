/**
 * Política de contraseñas — F&U Perfumes.
 *
 * Requisitos (aplicados al registrarse, cambiar contraseña y crear admin):
 *   · Mínimo 12 caracteres
 *   · Al menos 1 mayúscula, 1 minúscula, 1 número y 1 símbolo
 *   · No estar en el top de contraseñas filtradas
 *   · No aparecer en la filtración HaveIBeenPwned (API k-anonymity,
 *     gratuita y sin enviar la contraseña; si la API no responde,
 *     se aplica solo la lista local).
 */

import { createHash } from "crypto";

const COMMON_PASSWORDS = new Set([
  "1234", "12345", "123456", "1234567", "12345678", "123456789", "1234567890",
  "000000", "111111", "121212", "123123", "654321", "696969", "666666",
  "888888", "987654321", "159753", "112233", "147258369", "1234qwer",
  "password", "password1", "password123", "passw0rd", "contrasena",
  "contraseña", "contrasena123", "clave123", "micontrasena", "qwerty",
  "qwerty123", "qwertyuiop", "qwe123", "q1w2e3r4", "1q2w3e4r", "1qaz2wsx",
  "zaq12wsx", "asdfgh", "asdf123", "zxcvbn", "zxc123", "abc123", "abcd1234",
  "iloveyou", "tequiero", "quetequiero", "admin", "admin123", "admin2024",
  "administrator", "welcome", "welcome1", "bienvenido", "monkey", "dragon",
  "letmein", "football", "baseball", "basketball", "soccer", "hockey",
  "princess", "sunshine", "master", "hello", "freedom", "whatever",
  "trustno1", "batman", "superman", "spiderman", "michael", "jennifer",
  "jordan", "harley", "ranger", "hunter", "buster", "killer", "george",
  "charlie", "thomas", "robert", "access", "shadow", "maggie", "starwars",
  "pokemon", "minecraft", "google", "facebook", "gmail", "samsung", "apple",
  "iphone", "android", "nike", "adidas", "chanel", "dior", "mercedes",
  "netflix", "spotify", "instagram", "tiktok", "twitter", "amazon", "uber",
  "mexico", "mexico1", "mexicana", "tequila", "guadalajara", "monterrey",
  "cancun", "oxxo", "liverpool", "walmart", "bbva", "banorte", "santander",
  "hsbc", "paypal", "mercadopago", "rappi", "didi", "perfume", "perfumes",
  "fragancia", "fragancias", "aromas", "chanel5", "carolina", "herrera",
  "fuperfumes", "fuadmin", "fuadmin2026", "fuadmin2026*", "fu2026",
  "fu-perfumes", "fuperfumes2026", "fuadminperfumes", "chocolate", "cookie",
  "vanilla", "corazon", "mariposa", "estrella", "primavera", "princesa",
  "bonita", "hermosa", "guapo", "luna", "cielito", "miamor", "amormio",
]);

export type PasswordCheck = { ok: boolean; error?: string };

/** Validación síncrona: estructura + lista local de contraseñas comunes. */
export function validatePasswordStrength(pw: string): PasswordCheck {
  if (pw.length < 12) {
    return { ok: false, error: "La contraseña necesita al menos 12 caracteres" };
  }
  if (pw.length > 128) {
    return { ok: false, error: "La contraseña no puede superar 128 caracteres" };
  }
  if (!/[A-Z]/.test(pw)) {
    return { ok: false, error: "Incluye al menos una letra mayúscula" };
  }
  if (!/[a-z]/.test(pw)) {
    return { ok: false, error: "Incluye al menos una letra minúscula" };
  }
  if (!/[0-9]/.test(pw)) {
    return { ok: false, error: "Incluye al menos un número" };
  }
  if (!/[^A-Za-z0-9]/.test(pw)) {
    return {
      ok: false,
      error: "Incluye al menos un símbolo (por ejemplo ! · # · * · -)",
    };
  }
  if (COMMON_PASSWORDS.has(pw.toLowerCase())) {
    return {
      ok: false,
      error: "Esa contraseña es demasiado común — elige una más segura",
    };
  }
  return { ok: true };
}

/**
 * Comprueba la contraseña contra HaveIBeenPwned con k-anonymity:
 * solo sale de la máquina el SHA-1 truncado a 5 caracteres.
 * Devuelve true si la contraseña aparece en filtraciones conocidas.
 * Si la API no está accesible, devuelve false (falla abierto) —
 * la estructura mínima ya fue validada por validatePasswordStrength.
 */
export async function isPwnedPassword(pw: string): Promise<boolean> {
  try {
    const sha1 = createHash("sha1").update(pw).digest("hex").toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      signal: AbortSignal.timeout(4000),
      headers: { "add-padding": "true" },
    });
    if (!res.ok) return false;
    const text = await res.text();
    for (const line of text.split("\n")) {
      const [hashSuffix, count] = line.trim().split(":");
      if (
        hashSuffix === suffix &&
        Number.parseInt(count ?? "0", 10) > 0
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Validación completa para guardar una contraseña nueva.
 * Devuelve el mensaje de error o null si es válida.
 */
export async function assertPasswordUsable(pw: string): Promise<string | null> {
  const local = validatePasswordStrength(pw);
  if (!local.ok) return local.error ?? "Contraseña insegura";
  if (await isPwnedPassword(pw)) {
    return "Esa contraseña aparece en filtraciones conocidas — elige otra";
  }
  return null;
}
