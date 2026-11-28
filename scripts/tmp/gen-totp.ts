/**
 * Genera el código TOTP vigente a partir del secreto base32 (RFC 6238,
 * SHA-1, 6 dígitos, paso 30 s) — mismo algoritmo que src/lib/totp.ts.
 * Uso: bun run scripts/tmp/gen-totp.ts <secret> [offsetSegundos]
 */
import { createHmac } from "crypto";

const b32decode = (input: string): Buffer => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of input.replace(/=+$/, "").toUpperCase()) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    bits += idx.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
};

function totp(secret: string, offsetSec = 0): { code: string; secsLeft: number } {
  const key = b32decode(secret);
  const counter = Math.floor((Date.now() / 1000 + offsetSec) / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", key).update(buf).digest();
  const off = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[off] & 0x7f) << 24) |
    (hmac[off + 1] << 16) |
    (hmac[off + 2] << 8) |
    hmac[off + 3];
  return {
    code: String(bin % 1_000_000).padStart(6, "0"),
    secsLeft: 30 - (Math.floor(Date.now() / 1000) % 30),
  };
}

const secret = process.argv[2] ?? "";
if (!secret) {
  console.error("uso: bun run scripts/tmp/gen-totp.ts <secretBase32>");
  process.exit(1);
}
const { code, secsLeft } = totp(secret);
console.log(JSON.stringify({ code, secsLeft }));
