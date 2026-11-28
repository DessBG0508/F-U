import "dotenv/config";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
  max: 2,
});

const SLUGS = [
  "aurelia", "silver-999", "iris-diamond", "ambar-royale",
  "noir-acier", "ocean-noir", "deep-blue", "kit-signature", "mystique-or",
];

async function main() {
  const r = await pool.query(
    `update products set featured = true where slug = any($1) returning slug`,
    [SLUGS]
  );
  console.log(`Productos destacados: ${r.rowCount}`);
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
