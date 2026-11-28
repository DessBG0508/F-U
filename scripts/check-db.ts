import "dotenv/config";
import { Pool } from "pg";

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("SUPABASE_DB_URL no definida");
  process.exit(1);
}

const pool = new Pool({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
  max: 2,
  connectionTimeoutMillis: 15000,
});

async function main() {
  const tables = await pool.query<{ table_name: string; column_name: string; data_type: string }>(
    `select table_name, column_name, data_type
     from information_schema.columns
     where table_schema = 'public'
     order by table_name, ordinal_position`
  );
  const byTable = new Map<string, string[]>();
  for (const r of tables.rows) {
    const list = byTable.get(r.table_name) ?? [];
    list.push(`${r.column_name}:${r.data_type}`);
    byTable.set(r.table_name, list);
  }
  for (const [t, cols] of byTable) {
    console.log(`TABLE ${t}: ${cols.join(", ")}`);
  }
  const counts = await pool.query<{ t: string; c: string }>(
    `select 'products' t, count(*)::text c from products
     union all select 'users', count(*)::text from users
     union all select 'orders', count(*)::text from orders
     union all select 'subscribers', count(*)::text from subscribers`
  ).catch((e) => ({ rows: [] as { t: string; c: string }[] }));
  for (const r of counts.rows) console.log(`COUNT ${r.t} = ${r.c}`);
  await pool.end();
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
