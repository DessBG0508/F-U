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

const STATEMENTS = [
  // Productos: visibilidad y destacado gestionables desde el panel
  `alter table products add column if not exists active boolean not null default true`,
  `alter table products add column if not exists featured boolean not null default false`,
  // Pedidos: forma de pago y validación de pago (transferencia/efectivo)
  `alter table orders add column if not exists payment_method text not null default 'POR_CONFIRMAR'`,
  `alter table orders add column if not exists payment_confirmed boolean not null default false`,
  // Configuración editable del sitio (redes, contacto, horarios, pagos, inicio)
  `create table if not exists site_settings (
     id integer primary key default 1,
     data jsonb not null,
     updated_at timestamptz not null default now()
   )`,
  `alter table site_settings enable row level security`,
];

async function main() {
  for (const sql of STATEMENTS) {
    await pool.query(sql);
    console.log("OK:", sql.replace(/\s+/g, " ").slice(0, 80));
  }
  await pool.end();
  console.log("Migración aplicada correctamente.");
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
