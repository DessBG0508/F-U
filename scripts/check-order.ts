import "dotenv/config";
import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 2 });
async function main() {
  const r = await pool.query(`select reference, payment_method, payment_confirmed from orders where reference='FU-948814'`);
  console.log(r.rows[0]);
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
