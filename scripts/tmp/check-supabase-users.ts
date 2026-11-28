import { Pool } from "pg";
const pool = new Pool({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
  max: 1,
});
try {
  const users = await pool.query(
    "select id, name, email, role, totp_enabled, blocked_at is not null as blocked, created_at from public.users order by created_at asc limit 30"
  );
  console.log("USERS in Supabase:", JSON.stringify(users.rows, null, 2));
  const roles = await pool.query(
    "select u.email, ur.role_id from public.user_roles ur join public.users u on u.id = ur.user_id"
  );
  console.log("RBAC roles:", JSON.stringify(roles.rows, null, 2));
  const tables = await pool.query(
    "select tablename, rowsecurity from pg_tables where schemaname='public' order by tablename"
  );
  console.log("TABLES+RLS:", JSON.stringify(tables.rows, null, 2));
} catch (e) {
  console.error("ERROR:", e instanceof Error ? e.message : e);
} finally {
  await pool.end();
}
