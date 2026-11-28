import { Pool } from "pg";
import { createHash } from "crypto";
import { createCipheriv, createDecipheriv } from "crypto";
const pool = new Pool({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 1 });
const rows = await pool.query("select totp_secret from public.users where email = $1", ["admin@fuperfumes.com"]);
await pool.end();
const encrypted = rows.rows[0]?.totp_secret;
if (!encrypted) { console.log("NO SECRET"); process.exit(1); }
const key = createHash("sha256").update(process.env.AUTH_SECRET ?? "").digest();
const [ivB64, tagB64, dataB64] = encrypted.split(".");
const d = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
d.setAuthTag(Buffer.from(tagB64, "base64url"));
const plain = Buffer.concat([d.update(Buffer.from(dataB64, "base64url")), d.final()]).toString("utf8");
console.log(plain);
