# F&U Perfumes

Aromas que enamoran. Detalles que cuentan.

Tienda en línea de perfumes por encargo para el mercado mexicano. Next.js 16 (App Router) + TypeScript + Supabase (Postgres) con capa de respaldo Prisma/SQLite.

## Características

- Catálogo de 17 fragancias en 5 colecciones (Mujer, Hombre, Unisex, Kits, Novedades)
- Carrito, wishlist y checkout por encargo con **anticipo 50% + saldo contra entrega**
- Cuentas de cliente con sesiones firmadas (scrypt + HMAC), 2FA opcional
- Panel de administración: catálogo, banners, pagos (comprobantes), usuarios/roles, auditoría
- Newsletter, emails transaccionales, analytics (GA4/Clarity) y SEO completo (sitemap, JSON-LD, OG)
- Moneda: MXN en todo el sitio
- Seguridad: CSP estricta, rate limiting, CSRF double-submit, cifrado PII AES-256-GCM, RLS en Supabase

## Stack

| Capa | Tecnología |
|---|---|
| Framework | Next.js 16 · App Router · TypeScript 5 |
| Estilos | Tailwind CSS 4 · shadcn/ui · lucide-react |
| Base de datos | Supabase Postgres (producción) · Prisma + SQLite (respaldo) |
| Estado | Zustand (per-account localStorage) |
| Email | React Email |

## Desarrollo

```bash
bun install
bun run dev        # http://localhost:3000
bun run lint
bun run db:push    # sincroniza schema Prisma
```

Variables de entorno requeridas en `.env` (ver `.env.example` si existe; no se commitean secretos):

- `SUPABASE_DB_URL` — cadena de conexión Postgres (pooler)
- `AUTH_SECRET` — clave HMAC de sesiones
- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## Nota sobre imágenes

Las imágenes de producto en `public/products/` se gestionan desde el panel de administración (`/admin/productos`) o se suben directamente a este repositorio.

---

F&U Perfumes — distribuidor autorizado. Los perfumes se venden por encargo; no fabricamos fragancias.
