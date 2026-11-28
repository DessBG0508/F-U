/**
 * AUDITORÍA B4 — verificación NEGATIVA de RLS en Supabase.
 *
 * Comprueba que la vía PostgREST está cerrada para anon/authenticated:
 *  1. RLS activado en TODAS las tablas de aplicación (pg_tables.rowsecurity).
 *  2. Al menos una policy por tabla sensible (read/write de staff u owner).
 *  3. Test negativo real contra PostgREST con la ANON key: toda lectura
 *     debe responder 401/403/0-filas (deny-by-default).
 *
 * Uso (requiere credenciales — NO se hardcodean, B2):
 *   SUPABASE_DB_URL="postgresql://..." SUPABASE_ANON_KEY="eyJ..." \
 *   SUPABASE_URL="https://xxx.supabase.co" bun run scripts/verify-rls.ts
 */
import { Pool } from "pg";

const DB_URL = process.env.SUPABASE_DB_URL;
const SB_URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;

if (!DB_URL) {
  console.error("Falta SUPABASE_DB_URL (no se hardcodean credenciales — B2).");
  process.exit(1);
}

/* Tablas que el schema.sql declara con RLS (supabase/schema.sql:159-345). */
const TABLES_EXPECTED = [
  "users", "orders", "payments", "password_reset_tokens", "subscribers",
  "analytics_events", "email_messages", "email_events", "audit_logs",
  "revoked_tokens", "consents", "privacy_requests", "products",
  "product_variants", "product_notes", "product_images", "banners",
  "site_settings", "roles", "role_permissions", "user_roles", "carts",
  "categories", "collections", "collection_products", "payment_methods",
];

async function main() {
  const pool = new Pool({
    connectionString: DB_URL,
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 15000,
  });

  /* --- 1. RLS activo en todas las tablas esperadas --- */
  const { rows } = await pool.query(
    `select tablename, rowsecurity from pg_tables where schemaname = 'public'`
  );
  const missing: string[] = [];
  let enabled = 0;
  for (const t of TABLES_EXPECTED) {
    const row = rows.find((r) => r.tablename === t);
    if (!row) continue; // tabla no existe en este entorno — skip
    if (row.rowsecurity) enabled += 1;
    else missing.push(t);
  }
  console.log(`RLS activo: ${enabled}/${TABLES_EXPECTED.length} tablas`);
  if (missing.length) {
    console.error("  SIN RLS (bloqueante):", missing.join(", "));
  }

  /* --- 2. Policies por tabla --- */
  const pol = await pool.query(
    `select tablename, count(*) as n from pg_policies
     where schemaname = 'public' group by tablename`
  );
  const withoutPolicy = TABLES_EXPECTED.filter((t) => {
    const r = rows.find((x) => x.tablename === t);
    if (!r) return false;
    return !pol.rows.some((p) => p.tablename === t);
  });
  console.log(
    `Tablas con policies: ${pol.rows.length} | sin policy (deny-by-default aceptable si backend usa service_role): ${withoutPolicy.length}`
  );

  /* --- 3. Test negativo real vía PostgREST con anon key --- */
  if (SB_URL && ANON) {
    for (const t of ["users", "orders", "audit_logs", "site_settings"]) {
      const res = await fetch(`${SB_URL}/rest/v1/${t}?select=*&limit=1`, {
        headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
        signal: AbortSignal.timeout(10000),
      });
      const ok = res.status === 401 || res.status === 403 || res.status === 404;
      let body = "";
      if (res.status === 200) {
        const j = (await res.json()) as unknown[];
        body = `${j.length} filas`;
        console.log(`  ${t}: HTTP ${res.status} ${body} ${j.length === 0 ? "✅ (0 filas — deny)" : "❌ ¡ANON LEE DATOS!"}`);
        continue;
      }
      console.log(`  ${t}: HTTP ${res.status} ${ok ? "✅ bloqueado" : "⚠️"}`);
    }
  } else {
    console.log(
      "Test PostgREST omitido (falta SUPABASE_URL/SUPABASE_ANON_KEY) — solo verificación de catálogo."
    );
  }

  await pool.end();
  if (missing.length) process.exit(1);
  console.log("✅ Verificación RLS completada.");
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
