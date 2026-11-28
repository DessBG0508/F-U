import "dotenv/config";
import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 2 });
async function main() {
  const r = await pool.query(`delete from orders where reference='FU-682007' returning reference`);
  console.log("Pedido de prueba eliminado:", r.rows);
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
