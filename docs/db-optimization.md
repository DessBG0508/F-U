# Optimización de base de datos — F&U Perfumes

> Task 6 · Escalabilidad. Cambios **aditivos** (no destructivos): índices nuevos,
> tabla `AnalyticsEvent` y réplica opcional de lectura. Sin renombres ni
> reestructuras de modelos existentes.

## 1. Índices Prisma (SQLite local) — `prisma/schema.prisma`

| Modelo | Índice | Uso |
|---|---|---|
| `CatalogProduct` | `@@index([categoryId, isActive])` | Listado por categoría (storefront) |
| `CatalogProduct` | `@@index([isActive])` | Feed de productos activos |
| `CatalogProduct` | `@@index([family, isActive])` | Filtro por familia olfativa |
| `ProductVariant` | `@@index([productId])` | Variantes en ficha PDP |
| `ProductImage` | `@@index([productId])` | Galería en PDP |
| `CollectionProduct` | `@@index([productId])` | Reverse lookup: ¿en qué colecciones está X? |
| `Order` | `@@index([userId, status, createdAt])` | Panel admin: pedidos de un usuario por estado |
| `Order` | `@@index([createdAt])` | Feed cronológico global |
| `ProductReview` | `@@index([productId, createdAt])` | Reseñas recientes por producto |
| `ProductReview` | `@@index([isVerified])` | Badge "compra verificada" / moderación |
| `Subscriber` | `@@index([status])` | Filtro por estado en /admin/newsletter |

Aplicado con `bun run db:push` (sincronizado sin pérdida de datos, client regenerado).

## 2. Modelo `AnalyticsEvent` — `prisma/schema.prisma`

Eventos custom del storefront: `add_to_cart`, `checkout_start`,
`checkout_complete`, `newsletter_signup`, `search`, `product_view`…

* `props`: String JSON serializado (Prisma+SQLite no soporta listas/JSON nativo).
* `sessionId`: id anónimo por visitante (cookie `fu_sid_anon`).
* Índices: `name`, `createdAt`, `sessionId`.
* Se almacenan localmente y se reenvían a GA4/Mixpanel si hay credenciales.

## 3. Esquema Supabase (PostgreSQL) — `supabase/schema.sql`

Sección nueva al final: `-- ==== ANALYTICS ESCALABILIDAD: ÍNDICES + EVENTOS ====`
(100 % idempotente: `create … if not exists`, se puede re-ejecutar en el SQL Editor).

* `idx_catalog_products_category_active (category_id, is_active)`
* `idx_catalog_products_active (is_active)`
* `idx_catalog_products_family_active (family, is_active)`
* `idx_product_variants_product (product_id)`
* `idx_product_images_product (product_id)`
* `idx_collection_products_product (product_id)`
* `idx_orders_user_status_created (user_id, status, created_at desc)`
* `orders_created_at_idx (created_at desc)` — ya existía; re-declarado por idempotencia
* `idx_product_reviews_product_created (product_id, created_at desc)`
* `idx_product_reviews_verified (is_verified)`
* `idx_subscribers_status (status)`
* Tabla `public.analytics_events` (props `jsonb`, default `'{}'`) con índices
  `analytics_events_name_idx`, `analytics_events_created_at_idx (desc)`,
  `analytics_events_session_idx` y **RLS habilitado sin políticas públicas**
  (acceso solo desde el servidor con la service role key).

> Nota: los nombres de columnas en Supabase son snake_case (`category_id`,
> `is_active`, `product_id`, `user_id`, `created_at`, `is_verified`) y difieren
> de los nombres camelCase de Prisma — verificado contra el esquema existente.

## 4. Réplica de lectura + pooling — `src/lib/pg.ts`

* **`pgQuery<T>(text, params)`** — sin cambios de firma: escrituras y todo lo
  existente (consistencia inmediata sobre el primario).
* **`pgQueryRead<T>(text, params)`** — NUEVO: para queries read-heavy del
  storefront (listados, PDP, reseñas, búsquedas). Enruta a la réplica definida
  en `SUPABASE_DB_REPLICA_URL`; si no está configurada, cae al pool primario
  (fallback transparente, cero cambios en callers).
* Pool primario endurecido: `max: Number(process.env.PG_POOL_MAX ?? 5)`,
  `idleTimeoutMillis: 30_000`, se conservan `ssl` y `connectionTimeoutMillis`.
* El pooler de Supabase (puerto 6543, pgbouncer modo transaction) ya está
  activo vía `SUPABASE_DB_URL`; los pools comparten la misma config base.

## Pendiente / siguientes pasos

1. Ejecutar la sección nueva de `supabase/schema.sql` en el SQL Editor de
   Supabase (staging → producción).
2. Si Supabase ofrece read replica: definir `SUPABASE_DB_REPLICA_URL` en
   `.env` y migrar gradualmente las lecturas del storefront a `pgQueryRead`.
3. Endpoint de ingesta (`/api/analytics/event`) + reenvío a GA4/Mixpanel con
   las credenciales cuando estén disponibles (fuera del alcance de esta tarea).
