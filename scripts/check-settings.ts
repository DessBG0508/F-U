import "dotenv/config";
import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 2 });
async function main() {
  const r = await pool.query(`select data from site_settings where id=1`);
  const d = r.rows[0]?.data;
  console.log("social.instagram =", d?.social?.instagram);
  console.log("bank =", JSON.stringify(d?.payments?.bank));
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
