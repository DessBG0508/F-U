/**
 * EXPORT CSV — Backup mensual (checklist pre-launch · F&U Perfumes).
 *
 * Exporta productos (catálogo normalizado) y pedidos (+items) a CSV:
 *   db/exports/products-YYYY-MM-DD.csv
 *   db/exports/orders-YYYY-MM-DD.csv
 *   db/exports/order-items-YYYY-MM-DD.csv
 *
 * Dual-backend como el resto de la plataforma:
 *   · SUPABASE_DB_URL definida → Postgres (pg, tablas snake_case)
 *   · sin ella → Prisma/SQLite (tablas PascalCase)
 *
 * Cron sugerido (mensual, día 1 a las 07:00):
 *   0 0 7 1 * ?   →  bun run scripts/export-csv.ts
 * Los CSV van a almacenamiento externo (S3/Drive) — nunca solo en el
 * servidor que sirve la tienda. Retención sugerida: 24 meses.
 *
 * Uso:  bun run scripts/export-csv.ts
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT_DIR = join(process.cwd(), "db", "exports");
const today = new Date().toISOString().slice(0, 10);

function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v).replace(/\r?\n/g, " ").trim();
  return /[";,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  return [
    headers.join(","),
    ...rows.map((r) => r.map(csvEscape).join(",")),
  ].join("\n");
}

/* ---------------- Postgres (Supabase) ---------------- */

async function exportPg(): Promise<void> {
  const { Pool } = await import("pg");
  const pool = new Pool({
    connectionString: process.env.SUPABASE_DB_URL,
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 15000,
  });

  const products = await pool.query(
    `select p.id, p.slug, p.name, p.subtitle, p.brand, p.description,
            c.slug as category, p.family, p.format, p.is_active,
            p.is_featured, p.is_new, p.rating, p.review_count, p.created_at
     from catalog_products p
     left join categories c on c.id = p.category_id
     order by p.created_at desc`
  );
  const variants = await pool.query(
    `select sku, product_id, size_ml, price, old_price, stock, is_default
     from product_variants order by product_id, size_ml`
  );
  const orders = await pool.query(
    `select id, reference, customer, phone, email, status, total,
            payment_method, created_at
     from orders order by created_at desc`
  );
  const items = await pool.query(
    `select o.reference, i.product_name, i.size_label, i.price, i.qty
     from order_items i join orders o on o.id = i.order_id
     order by o.created_at desc`
  );

  writeFileSync(
    join(OUT_DIR, `products-${today}.csv`),
    toCsv(
      ["id", "slug", "nombre", "subtitulo", "brand", "categoria", "familia", "formato", "activo", "destacado", "nuevo", "rating", "resenas", "creado"],
      products.rows.map((p: Record<string, unknown>) => Object.values(p))
    )
  );
  writeFileSync(
    join(OUT_DIR, `product-variants-${today}.csv`),
    toCsv(
      ["sku", "product_id", "ml", "precio", "precio_anterior", "stock", "default"],
      variants.rows.map((v: Record<string, unknown>) => Object.values(v))
    )
  );
  writeFileSync(
    join(OUT_DIR, `orders-${today}.csv`),
    toCsv(
      ["id", "referencia", "cliente", "telefono", "email", "estado", "total", "pago", "creado"],
      orders.rows.map((o: Record<string, unknown>) => Object.values(o))
    )
  );
  writeFileSync(
    join(OUT_DIR, `order-items-${today}.csv`),
    toCsv(
      ["referencia", "producto", "tamano", "precio", "cantidad"],
      items.rows.map((i: Record<string, unknown>) => Object.values(i))
    )
  );
  await pool.end();
}

/* ---------------- SQLite (Prisma) ---------------- */

async function exportSqlite(): Promise<void> {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();

  const products = await db.catalogProduct.findMany({
    orderBy: { createdAt: "desc" },
    include: { category: true, variants: true, reviews: { select: { rating: true } } },
  });
  const orders = await db.order.findMany({
    orderBy: { createdAt: "desc" },
  });

  writeFileSync(
    join(OUT_DIR, `products-${today}.csv`),
    toCsv(
      ["id", "slug", "nombre", "subtitulo", "brand", "categoria", "familia", "formato", "activo", "destacado", "nuevo", "rating", "resenas", "creado"],
      products.map((p) => {
        const ratings = p.reviews.map((r) => r.rating);
        const rating =
          ratings.length > 0
            ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
            : "";
        return [
          p.id, p.slug, p.name, p.subtitle, p.brand,
          p.category?.name ?? "", p.family, p.format,
          p.isActive, p.isFeatured, p.isNew, rating, ratings.length,
          p.createdAt.toISOString(),
        ];
      })
    )
  );
  writeFileSync(
    join(OUT_DIR, `product-variants-${today}.csv`),
    toCsv(
      ["sku", "product_id", "ml", "precio", "precio_anterior", "stock", "default"],
      products.flatMap((p) =>
        p.variants.map((v) => [
          v.sku, v.productId, v.sizeMl, v.price, v.oldPrice, v.stock, v.isDefault,
        ])
      )
    )
  );
  writeFileSync(
    join(OUT_DIR, `orders-${today}.csv`),
    toCsv(
      ["id", "referencia", "cliente", "telefono", "email", "estado", "total", "pago", "creado"],
      orders.map((o) => [
        o.id, o.reference, o.customer, o.phone, o.email ?? "",
        o.status, o.total, o.paymentMethod, o.createdAt.toISOString(),
      ])
    )
  );
  writeFileSync(
    join(OUT_DIR, `order-items-${today}.csv`),
    toCsv(
      ["referencia", "producto", "tamano", "precio", "cantidad"],
      orders.flatMap((o) => {
        let items: { name?: string; sizeLabel?: string; price?: number; qty?: number }[] = [];
        try {
          items = JSON.parse(o.items) as typeof items;
        } catch {
          /* pedido corrupto → fila vacía */
        }
        return items.map((i) => [o.reference, i.name ?? "", i.sizeLabel ?? "", i.price ?? 0, i.qty ?? 0]);
      })
    )
  );
  await db.$disconnect();
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  const pg = Boolean(process.env.SUPABASE_DB_URL?.trim());
  console.log(`Export CSV ${today} — backend: ${pg ? "postgres (Supabase)" : "sqlite"}`);
  if (pg) await exportPg();
  else await exportSqlite();
  console.log(`Listo → ${OUT_DIR}/ (products, product-variants, orders, order-items)`);
}

main().catch((e) => {
  console.error("Export falló:", e.message);
  process.exit(1);
});
