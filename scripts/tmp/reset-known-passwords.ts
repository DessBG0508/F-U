/**
 * Restablece las contraseñas de las cuentas existentes en Supabase
 * (backend REAL de la app: SUPABASE_DB_URL) a valores conocidos para
 * que el equipo pueda probar cliente + admin.
 *
 * Formato de hash idéntico a src/lib/auth.ts (scrypt N=16384,r=8,p=1,
 * keyLen=64, "salt:hash" hex) — verifyPassword() lo verifica sin cambios.
 *
 * Uso:  set -a; source .env; set +a; bun run scripts/tmp/reset-known-passwords.ts
 *
 * Seguridad: el hash NUNCA se imprime (política B10). Las contraseñas se
 * pasan por variable de entorno del propio script (aquí fijas a propósito
 * para pruebas) y se recomienda rotarlas desde /cuenta → Seguridad.
 */
import { randomBytes, scryptSync } from "crypto";
import { Pool } from "pg";

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, SCRYPT_PARAMS).toString("hex");
  return `${salt}:${hash}`;
}

const ACCOUNTS: { email: string; password: string }[] = [
  { email: "admin@fuperfumes.com", password: "Direccion-F&U-2026!" },
  { email: "prueba@test.com", password: "Cliente-Prueba-2026!" },
  { email: "carlos@test.mx", password: "Cliente-Prueba-2026!" },
];

async function main() {
  const url = process.env.SUPABASE_DB_URL?.trim();
  if (!url) throw new Error("SUPABASE_DB_URL no definido");
  const pool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    max: 1,
  });

  for (const { email, password } of ACCOUNTS) {
    const hash = hashPassword(password);
    const res = await pool.query(
      `update public.users set password_hash = $1, role = case when email = 'admin@fuperfumes.com' then 'ADMIN' else role end
       where email = $2`,
      [hash, email]
    );
    if (res.rowCount === 0) {
      console.log(`[skip] ${email} no existe en Supabase`);
    } else {
      console.log(`[ok] ${email} → contraseña restablecida`);
    }
  }

  // Confirmación sin exponer hashes: solo verificamos que el formato es salt:hash
  const check = await pool.query(
    `select email, length(password_hash) as len from public.users order by created_at`
  );
  console.log("Estado:", JSON.stringify(check.rows));
  await pool.end();
}

main().catch((e) => {
  console.error("ERROR:", e instanceof Error ? e.message : e);
  process.exit(1);
});
