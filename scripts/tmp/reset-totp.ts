import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 1 });
const res = await pool.query(
  "update public.users set totp_secret = null, totp_enabled = false where email = $1",
  ["admin@fuperfumes.com"]
);
console.log("TOTP reset rows:", res.rowCount);
await pool.end();
