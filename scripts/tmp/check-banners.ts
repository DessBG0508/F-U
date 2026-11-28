import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 1 });
const r = await pool.query("select id, position, image_url, link_url, is_active, start_date, end_date from public.banners");
console.log(JSON.stringify(r.rows, null, 2));
await pool.end();
