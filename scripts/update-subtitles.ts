/**
 * REQ USUARIO — "elimina el color, pon una frase o solo la línea":
 * Los subtítulos tipo color/acabado (Sapphire, Silver, Chrome, Carbon,
 * Dark, Crystal, Dorada, Lagoon, Deep Waters, Steel) se sustituyen por
 * frases olfativas (notas clave) — sin referencias cromáticas.
 * Se aplica en Supabase (products + catalog_products) y en SQLite local.
 */
import { Pool } from "pg";
import { PrismaClient } from "@prisma/client";

const UPDATES: Record<string, string> = {
  "deep-blue": "Ozono & Bergamota", // era "Sapphire Absolute" (azul)
  "cuir-argent": "Cuero & Azafrán", // era "Silver Leather" (plateado)
  "silver-999": "Pomelo & Salvia", // era "Chrome Edition" (cromado)
  "carbon-royale": "Ládan & Oud", // era "Intense Carbon" (carbón)
  "bois-noir": "Sándalo & Cacao", // era "Dark Woods" (oscuro)
  "iris-diamond": "Iris & Bruma Marina", // era "Crystal Aquatic" (cristal)
  "mystique-or": "Orquídea & Incienso", // era "Noche Dorada" (dorado)
  "aqua-mystique": "Pepino & Té Verde", // era "Lagoon Mist" (agua)
  "ocean-noir": "Sal Marina & Menta", // era "Deep Waters" (oscuro)
  "noir-acier": "Cuero Ahumado & Tabaco", // era "Steel & Smoke" (acero)
};

async function main() {
  /* ---------- Supabase ---------- */
  const pool = new Pool({
    connectionString: process.env.SUPABASE_DB_URL,
    ssl: { rejectUnauthorized: false },
    max: 2,
  });
  let n = 0;
  for (const [slug, sub] of Object.entries(UPDATES)) {
    const r1 = await pool.query(
      "update products set subtitle = $1 where slug = $2 returning slug",
      [sub, slug]
    );
    const r2 = await pool.query(
      "update catalog_products set subtitle = $1 where slug = $2 returning slug",
      [sub, slug]
    );
    if (r1.rowCount || r2.rowCount) n += 1;
    console.log(`${slug}: "${sub}" (products:${r1.rowCount ?? 0} catalog:${r2.rowCount ?? 0})`);
  }
  await pool.end();
  console.log(`Supabase actualizado: ${n}/${Object.keys(UPDATES).length}`);

  /* ---------- SQLite local (fallback consistente) ---------- */
  const db = new PrismaClient();
  for (const [slug, sub] of Object.entries(UPDATES)) {
    const p = await db.product.updateMany({ where: { slug }, data: { subtitle: sub } });
    const c = await db.catalogProduct.updateMany({ where: { slug }, data: { subtitle: sub } });
    if (p.count || c.count) console.log(`sqlite ${slug}: ok (${p.count + c.count})`);
  }
  await db.$disconnect();
  console.log("SQLite local actualizado.");
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exit(1);
});
