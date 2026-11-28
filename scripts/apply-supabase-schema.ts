/**
 * Aplica supabase/schema.sql a la base de datos de Supabase
 * (vía SUPABASE_DB_URL). Idempotente — puede ejecutarse varias veces.
 *
 * Uso: bun run scripts/apply-supabase-schema.ts
 */
import { readFileSync } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { getPgPool } from "../src/lib/pg";

const SQL_PATH = path.join(process.cwd(), "supabase", "schema.sql");

/**
 * Sustituye el placeholder :ADMIN_HASH por el hash del admin local (SQLite)
 * — así la contraseña de .env sirve en ambos backends sin publicarla aquí.
 */
async function resolveAdminHash(sql: string): Promise<string> {
  if (!sql.includes(":ADMIN_HASH")) return sql;
  const prisma = new PrismaClient();
  try {
    const email = (process.env.ADMIN_EMAIL ?? "admin@fuperfumes.com").toLowerCase();
    const admin = await prisma.user.findUnique({
      where: { email },
      select: { passwordHash: true },
    });
    if (admin?.passwordHash) {
      console.log("[schema] :ADMIN_HASH sustituido por el hash local del admin");
      return sql.replace(":ADMIN_HASH", admin.passwordHash);
    }
    console.log(
      "[schema] sin admin local — se omite el INSERT del admin (ejecuta scripts/create-admin.ts)"
    );
    return sql.replace(
      /insert into public\.users[\s\S]*?on conflict \(email\) do update[\s\S]*?password_hash = excluded\.password_hash;/,
      "-- admin omitido: sin hash local"
    );
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Divide el archivo SQL en sentencias.
 *  · Elimina comentarios de línea completa FUERA de bloques $$ (antes de
 *    acumular — así una sentencia nunca puede quedar contaminada ni ser
 *    descartada por contener un comentario tipo "-- Acciones: create …").
 *  · NO corta dentro de bloques dollar-quoted ($$ … $$, funciones DO).
 */
function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inDollar = false;
  let dollarTag = "";

  for (const rawLine of sql.split("\n")) {
    const line =
      !inDollar && rawLine.trim().startsWith("--") ? "" : rawLine;
    current += line + "\n";

    if (!inDollar) {
      const m = line.match(/\$([a-zA-Z_][a-zA-Z0-9_]*)?\s*$/);
      if (m && line.includes("$" + (m[1] ?? ""))) {
        inDollar = true;
        dollarTag = m[1] ?? "";
      }
    } else {
      const closer = "$" + dollarTag;
      if (line.trimEnd().endsWith(closer) || line.includes(closer + ";")) {
        inDollar = false;
        dollarTag = "";
      }
    }

    if (!inDollar && line.trimEnd().endsWith(";")) {
      statements.push(current.trim());
      current = "";
    }
  }
  if (current.trim()) statements.push(current.trim());

  // Descarta sentencias vacías o compuestas solo por comentarios
  return statements.filter((s) => {
    const withoutComments = s
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .trim();
    return withoutComments.length > 0;
  });
}

async function main() {
  const raw = await resolveAdminHash(readFileSync(SQL_PATH, "utf8"));

  const statements = splitStatements(raw);
  const pool = getPgPool();

  console.log(`[schema] ejecutando ${statements.length} sentencias…`);

  let ok = 0;
  for (const stmt of statements) {
    const head = stmt.replace(/\s+/g, " ").slice(0, 60);
    try {
      await pool.query(stmt);
      ok++;
      console.log(`  ✓ ${head}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // pgcrypto es opcional en PG13+ (gen_random_uuid es nativo)
      if (msg.includes("pgcrypto") || msg.includes("extension")) {
        console.log(`  – omitido (opcional): ${head}`);
        ok++;
      } else {
        console.error(`  ✗ ${head}\n    → ${msg}`);
        throw e;
      }
    }
  }

  // Verificación
  const tables = await pool.query(
    `select table_name from information_schema.tables
     where table_schema='public' order by table_name`
  );
  console.log(
    "[schema] tablas:",
    tables.rows.map((r) => r.table_name).join(", ")
  );
  const admin = await pool.query(
    `select email, role from users where role='ADMIN' limit 1`
  );
  console.log(
    "[schema] admin:",
    admin.rows[0] ? `${admin.rows[0].email} (${admin.rows[0].role})` : "no encontrado"
  );

  await pool.end();
  console.log("[schema] ✓ listo");
}

main().catch((e) => {
  console.error("[schema] ERROR:", e.message ?? e);
  process.exit(1);
});
