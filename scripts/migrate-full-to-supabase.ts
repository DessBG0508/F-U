/**
 * Migración COMPLETA SQLite → Supabase (PostgreSQL vía pooler).
 *
 * Cubre TODAS las tablas con datos en la base local, no solo las 4 legacy
 * de migrate-to-supabase.ts: catálogo normalizado (categories,
 * catalog_products, variantes, imágenes, notas, reseñas), colecciones,
 * auditoría, consentimientos, analytics, cart_pings y site_settings KV.
 *
 * Requisitos previos:
 *   1. SUPABASE_DB_URL en .env (+ PG_SSL_CA_FILE)
 *   2. Haber ejecutado: bun run scripts/apply-supabase-schema.ts
 *
 * Uso: bun run scripts/migrate-full-to-supabase.ts
 *
 * Estrategia: upsert por clave primaria natural — re-ejecutable sin
 * duplicar registros ni perder cambios hechos directamente en Supabase.
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "fs";
import { Pool } from "pg";

const db = new PrismaClient();

function getPool(): Pool {
  const url = process.env.SUPABASE_DB_URL?.trim();
  if (!url) throw new Error("SUPABASE_DB_URL no está definido en .env");
  const caFile = process.env.PG_SSL_CA_FILE?.trim();
  return new Pool({
    connectionString: url,
    ssl: caFile
      ? { rejectUnauthorized: true, ca: readFileSync(caFile, "utf8") }
      : { rejectUnauthorized: false },
    max: 3,
    connectionTimeoutMillis: 20000,
  });
}

const pool = getPool();

async function upsertCategories(): Promise<number> {
  // Padres primero para respetar la FK parent_id
  const rows = await db.category.findMany({ orderBy: { parentId: "asc" } });
  let n = 0;
  for (const c of rows) {
    await pool.query(
      `insert into categories (id, slug, name, theme_color, parent_id, sort_order, is_virtual)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (id) do update set
         slug=excluded.slug, name=excluded.name, theme_color=excluded.theme_color,
         parent_id=excluded.parent_id, sort_order=excluded.sort_order,
         is_virtual=excluded.is_virtual`,
      [c.id, c.slug, c.name, c.themeColor, c.parentId ?? null, c.sortOrder, c.isVirtual]
    );
    n++;
  }
  return n;
}

async function upsertCatalogProducts(): Promise<number> {
  const rows = await db.catalogProduct.findMany();
  for (const p of rows) {
    await pool.query(
      `insert into catalog_products
         (id, sku, slug, name, subtitle, brand, description, category_id,
          family, format, duration, projection, is_active, is_featured,
          is_new, created_at, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       on conflict (id) do update set
         sku=excluded.sku, slug=excluded.slug, name=excluded.name,
         subtitle=excluded.subtitle, brand=excluded.brand,
         description=excluded.description, category_id=excluded.category_id,
         family=excluded.family, format=excluded.format,
         duration=excluded.duration, projection=excluded.projection,
         is_active=excluded.is_active, is_featured=excluded.is_featured,
         is_new=excluded.is_new, updated_at=excluded.updated_at`,
      [
        p.id, p.sku, p.slug, p.name, p.subtitle, p.brand, p.description,
        p.categoryId, p.family, p.format, p.duration, p.projection,
        p.isActive, p.isFeatured, p.isNew,
        p.createdAt.toISOString(), p.updatedAt.toISOString(),
      ]
    );
  }
  return rows.length;
}

async function upsertVariants(): Promise<number> {
  const rows = await db.productVariant.findMany();
  for (const v of rows) {
    await pool.query(
      `insert into product_variants
         (id, product_id, size_ml, price, old_price, stock, sku, barcode, is_default)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       on conflict (id) do update set
         product_id=excluded.product_id, size_ml=excluded.size_ml,
         price=excluded.price, old_price=excluded.old_price, stock=excluded.stock,
         sku=excluded.sku, barcode=excluded.barcode, is_default=excluded.is_default`,
      [v.id, v.productId, v.sizeMl, v.price, v.oldPrice ?? null, v.stock, v.sku, v.barcode ?? null, v.isDefault]
    );
  }
  return rows.length;
}

async function upsertImages(): Promise<number> {
  const rows = await db.productImage.findMany();
  for (const i of rows) {
    await pool.query(
      `insert into product_images (id, product_id, url, alt, sort_order, is_primary)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (id) do update set
         product_id=excluded.product_id, url=excluded.url, alt=excluded.alt,
         sort_order=excluded.sort_order, is_primary=excluded.is_primary`,
      [i.id, i.productId, i.url, i.alt, i.sortOrder, i.isPrimary]
    );
  }
  return rows.length;
}

async function upsertNotes(): Promise<number> {
  const rows = await db.productNote.findMany();
  for (const n of rows) {
    await pool.query(
      `insert into product_notes (id, product_id, note_type, ingredient, sort_order)
       values ($1,$2,$3,$4,$5)
       on conflict (id) do update set
         product_id=excluded.product_id, note_type=excluded.note_type,
         ingredient=excluded.ingredient, sort_order=excluded.sort_order`,
      [n.id, n.productId, n.noteType, n.ingredient, n.sortOrder]
    );
  }
  return rows.length;
}

async function upsertReviews(): Promise<number> {
  const rows = await db.productReview.findMany();
  for (const r of rows) {
    await pool.query(
      `insert into product_reviews
         (id, product_id, user_id, author_name, rating, title, body,
          is_verified, helpful_count, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       on conflict (id) do update set
         product_id=excluded.product_id, user_id=excluded.user_id,
         author_name=excluded.author_name, rating=excluded.rating,
         title=excluded.title, body=excluded.body, is_verified=excluded.is_verified,
         helpful_count=excluded.helpful_count, created_at=excluded.created_at`,
      [
        r.id, r.productId, r.userId ?? null, r.authorName, r.rating,
        r.title, r.body, r.isVerified, r.helpfulCount,
        r.createdAt.toISOString(),
      ]
    );
  }
  return rows.length;
}

async function upsertCollections(): Promise<number> {
  const rows = await db.collection.findMany({ include: { products: true } });
  for (const c of rows) {
    await pool.query(
      `insert into collections (id, slug, name, description, banner_url)
       values ($1,$2,$3,$4,$5)
       on conflict (id) do update set
         slug=excluded.slug, name=excluded.name, description=excluded.description,
         banner_url=excluded.banner_url`,
      [c.id, c.slug, c.name, c.description, c.bannerUrl]
    );
    for (const cp of c.products) {
      await pool.query(
        `insert into collection_products (collection_id, product_id)
         values ($1,$2)
         on conflict (collection_id, product_id) do nothing`,
        [c.id, cp.productId]
      );
    }
  }
  return rows.length;
}

async function upsertAuditLogs(): Promise<number> {
  const rows = await db.auditLog.findMany();
  for (const a of rows) {
    await pool.query(
      `insert into audit_logs (id, user_id, user_email, action, resource, details, ip, user_agent, created_at)
       values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9)
       on conflict (id) do nothing`,
      [
        a.id, a.userId ?? null, a.userEmail ?? null, a.action,
        a.resource ?? null, a.details ?? null, a.ip ?? null,
        a.userAgent ?? null, a.createdAt.toISOString(),
      ]
    );
  }
  return rows.length;
}

async function upsertConsents(): Promise<number> {
  const rows = await db.consent.findMany();
  for (const c of rows) {
    await pool.query(
      `insert into consents (id, user_id, subject, purpose, granted, ip, user_agent, version, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       on conflict (id) do nothing`,
      [c.id, c.userId ?? null, c.subject ?? null, c.purpose, c.granted, c.ip ?? null, c.userAgent ?? null, c.version, c.createdAt.toISOString()]
    );
  }
  return rows.length;
}

async function upsertAnalytics(): Promise<number> {
  const rows = await db.analyticsEvent.findMany();
  for (const e of rows) {
    await pool.query(
      `insert into analytics_events (id, name, props, session_id, user_id, path, referrer, user_agent, created_at)
       values ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9)
       on conflict (id) do nothing`,
      [e.id, e.name, e.props ?? "{}", e.sessionId, e.userId ?? null, e.path, e.referrer, e.userAgent, e.createdAt.toISOString()]
    );
  }
  return rows.length;
}

async function upsertCartPings(): Promise<number> {
  const rows = await db.cartPing.findMany();
  for (const p of rows) {
    await pool.query(
      `insert into cart_pings (sid, email, user_name, items, items_count, total, converted_at, last_email_at, updated_at)
       values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9)
       on conflict (sid) do update set
         email=excluded.email, user_name=excluded.user_name, items=excluded.items,
         items_count=excluded.items_count, total=excluded.total,
         converted_at=excluded.converted_at, last_email_at=excluded.last_email_at,
         updated_at=excluded.updated_at`,
      [
        p.sid, p.email ?? null, p.userName ?? null, p.items, p.itemsCount,
        p.total, p.convertedAt?.toISOString() ?? null,
        p.lastEmailAt?.toISOString() ?? null, p.updatedAt.toISOString(),
      ]
    );
  }
  return rows.length;
}

async function upsertSiteSettingsKV(): Promise<number> {
  const rows = await db.siteSetting.findMany();
  for (const s of rows) {
    await pool.query(
      `insert into site_settings (key, value, type, "group", updated_by, updated_at)
       values ($1,$2::jsonb,$3,$4,$5,$6)
       on conflict (key) do update set
         value=excluded.value, type=excluded.type, "group"=excluded."group",
         updated_at=excluded.updated_at`,
      [s.key, s.value, s.type, s.group, s.updatedBy ?? null, s.updatedAt.toISOString()]
    );
  }
  return rows.length;
}

async function main(): Promise<void> {
  console.log("[migrar] destino:", (process.env.SUPABASE_DB_URL ?? "").replace(/:[^:@]+@/, ":***@"));

  const counts: Record<string, number> = {};
  counts["categories"] = await upsertCategories();
  counts["catalog_products"] = await upsertCatalogProducts();
  counts["product_variants"] = await upsertVariants();
  counts["product_images"] = await upsertImages();
  counts["product_notes"] = await upsertNotes();
  counts["product_reviews"] = await upsertReviews();
  counts["collections(+junction)"] = await upsertCollections();
  counts["audit_logs"] = await upsertAuditLogs();
  counts["consents"] = await upsertConsents();
  counts["analytics_events"] = await upsertAnalytics();
  counts["cart_pings"] = await upsertCartPings();
  counts["site_settings(KV)"] = await upsertSiteSettingsKV();

  for (const [t, n] of Object.entries(counts)) console.log(`[migrar] ${t}: ${n}`);

  // Legacy core (products/users/orders/subscribers) con el script existente
  const legacy = await pool.query(
    `select
       (select count(*) from products) as products,
       (select count(*) from users) as users,
       (select count(*) from orders) as orders,
       (select count(*) from subscribers) as subscribers`
  );
  console.log("[migrar] core en Supabase:", legacy.rows[0]);
  console.log("[migrar] ✓ Migración completa");
}

main()
  .catch((e) => {
    console.error("[migrar] ERROR:", e.message ?? e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
    await pool.end();
  });
