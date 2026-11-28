/**
 * Prueba de conexión a Supabase (PostgreSQL por pooler).
 * Uso: SUPABASE_DB_URL="postgresql://..." bun run scripts/test-supabase-conn.ts
 * AUDITORÍA B2: la credencial NUNCA se hardcodea — solo via por entorno.
 */
import { Pool } from "pg";

const url = process.env.SUPABASE_DB_URL;

if (!url) {
  console.error(
    "ERROR: falta SUPABASE_DB_URL. Ejecuta:\n  SUPABASE_DB_URL=\"postgresql://...\" bun run scripts/test-supabase-conn.ts"
  );
  process.exit(1);
}

async function main() {
  const pool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 15000,
  });

  const t0 = Date.now();
  const v = await pool.query("select version() as v, current_database() as db");
  console.log("Conectado en", Date.now() - t0, "ms");
  console.log("  ", (v.rows[0] as { v: string }).v.slice(0, 60));
  console.log("   db:", (v.rows[0] as { db: string }).db);

  const tables = await pool.query(
    `select table_name from information_schema.tables
     where table_schema = 'public' order by table_name`
  );
  console.log(
    "tablas public:",
    tables.rows.length ? tables.rows.map((r) => r.table_name).join(", ") : "(ninguna)"
  );

  await pool.end();
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
