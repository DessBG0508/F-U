/**
 * Migra todos los datos de la base local (Prisma + SQLite) a Supabase
 * (PostgreSQL vía SUPABASE_DB_URL).
 *
 * Requisitos previos:
 *   1. Define SUPABASE_DB_URL en .env
 *   2. Ejecuta antes: bun run scripts/apply-supabase-schema.ts
 *
 * Uso: bun run scripts/migrate-to-supabase.ts
 *
 * Estrategia: upsert por clave natural (slug / email / reference) —
 * se puede re-ejecutar sin duplicar registros.
 */
import { PrismaClient } from "@prisma/client";
import { getPgPool } from "../src/lib/pg";

const db = new PrismaClient();
const pool = getPgPool();

async function migrateProducts() {
  const rows = await db.product.findMany();
  for (const p of rows) {
    await pool.query(
      `insert into products
         (id, slug, name, subtitle, category, family, type, description,
          notes_top, notes_heart, notes_base, duration, projection, sizes,
          price, compare_price, is_new, rating, reviews, image, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17,$18,$19,$20,$21)
       on conflict (slug) do update set
         name=excluded.name, subtitle=excluded.subtitle, category=excluded.category,
         family=excluded.family, type=excluded.type, description=excluded.description,
         notes_top=excluded.notes_top, notes_heart=excluded.notes_heart,
         notes_base=excluded.notes_base, duration=excluded.duration,
         projection=excluded.projection, sizes=excluded.sizes, price=excluded.price,
         compare_price=excluded.compare_price, is_new=excluded.is_new,
         rating=excluded.rating, reviews=excluded.reviews, image=excluded.image`,
      [
        p.id, p.slug, p.name, p.subtitle, p.category, p.family, p.type,
        p.description, p.notesTop, p.notesHeart, p.notesBase, p.duration,
        p.projection, p.sizes, p.price, p.comparePrice ?? null, p.isNew,
        p.rating, p.reviews, p.image, p.createdAt.toISOString(),
      ]
    );
  }
  console.log(`[migrar] products: ${rows.length} registros`);
}

async function migrateUsers() {
  const rows = await db.user.findMany();
  for (const u of rows) {
    await pool.query(
      `insert into users (id, name, email, phone, password_hash, role, created_at)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (email) do update set
         name=excluded.name, phone=excluded.phone,
         password_hash=excluded.password_hash, role=excluded.role`,
      [u.id, u.name, u.email, u.phone ?? null, u.passwordHash, u.role, u.createdAt.toISOString()]
    );
  }
  console.log(`[migrar] users: ${rows.length} registros`);
}

async function migrateOrders() {
  const rows = await db.order.findMany();
  for (const o of rows) {
    await pool.query(
      `insert into orders (id, reference, customer, phone, email, items, total, status, user_id, created_at)
       values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10)
       on conflict (reference) do update set
         customer=excluded.customer, phone=excluded.phone, email=excluded.email,
         items=excluded.items, total=excluded.total, status=excluded.status,
         user_id=excluded.user_id`,
      [
        o.id, o.reference, o.customer, o.phone, o.email ?? null,
        o.items, o.total, o.status, o.userId ?? null, o.createdAt.toISOString(),
      ]
    );
  }
  console.log(`[migrar] orders: ${rows.length} registros`);
}

async function migrateSubscribers() {
  const rows = await db.subscriber.findMany();
  for (const s of rows) {
    await pool.query(
      `insert into subscribers (id, name, email, source, created_at)
       values ($1,$2,$3,$4,$5)
       on conflict (email) do update set name=excluded.name, source=excluded.source`,
      [s.id, s.name, s.email, s.source, s.createdAt.toISOString()]
    );
  }
  console.log(`[migrar] subscribers: ${rows.length} registros`);
}

async function main() {
  console.log("[migrar] destino:", (process.env.SUPABASE_DB_URL ?? "").replace(/:[^:@]+@/, ":***@"));
  await migrateProducts();
  await migrateUsers();
  await migrateOrders();
  await migrateSubscribers();

  // Verificación de conteos
  const counts = await pool.query(
    `select
       (select count(*) from products) as products,
       (select count(*) from users) as users,
       (select count(*) from orders) as orders,
       (select count(*) from subscribers) as subscribers`
  );
  console.log("[migrar] conteos en Supabase:", counts.rows[0]);
  await pool.end();
  console.log("[migrar] ✓ Migración completada");
}

main()
  .catch((e) => {
    console.error("[migrar] ERROR:", e.message ?? e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
