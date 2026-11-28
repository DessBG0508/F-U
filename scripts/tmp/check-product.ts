import { Pool } from "pg";
const pool = new Pool({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false }, max: 1 });
const r = await pool.query("select id, slug, name, is_active, created_at from catalog_products where name ilike '%Prueba%' order by created_at desc limit 5");
console.log("PRODUCTOS:", JSON.stringify(r.rows, null, 2));
const v = await pool.query("select v.sku, v.size_ml, v.price from product_variants v join catalog_products p on p.id = v.product_id where p.name ilike '%Prueba%'");
console.log("VARIANTES:", JSON.stringify(v.rows, null, 2));
await pool.end();
