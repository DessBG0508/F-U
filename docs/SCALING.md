# Escalabilidad Sephora-grade — F&U Perfumes (Runbook)

> Guía operativa: caché, búsqueda, CDN/imágenes, base de datos, monitoreo,
> analítica y runbook de picos. Cada pieza se activa con variables de entorno,
> sin cambiar código.

---

## 1. Resumen

Implementado (todo aditivo, con degrade elegante si la variable no existe):

- **Caché unificada** (`src/lib/cache.ts`): Upstash REST (multi-instancia) o memoria en-proceso (default). Namespaces `settings/products/search/sessions/ratelimit` con hit/miss expuestos en `/api/health`.
- **Sesiones cacheadas** (`src/lib/session-cache.ts`): snapshot TTL 2 min + marcadores de revocación; la DB sigue siendo la fuente de verdad.
- **Rate limiting deslizante** (`src/lib/rate-limit.ts`): contadores atómicos sobre la caché (INCR en Redis, compartido entre nodos).
- **Búsqueda local** (`src/lib/search-index.ts`): typo tolerance, sinónimos ES, ingredientes, facets y autocomplete — con adaptador Meilisearch incluido.
- **Imágenes**: pipeline sharp 3 tallas AVIF+WebP (`/api/admin/upload`) + optimizer Next + cabeceras inmutables.
- **Monitoring**: Sentry gated por DSN (`instrumentation*.ts`), ring buffer + `audit_logs` como fallback, `/api/monitoring/test-error` y `/api/health`.
- **Analytics first-party** (`analytics-client/server.ts`): funnel en `analytics_events` + reenvío GA4 MP / Mixpanel.
- **DB**: índices (ver `docs/db-optimization.md`), réplica de lectura opcional vía `pgQueryRead`, pool ajustable.

```
                     ┌───────── CDN (Cloudflare / Vercel Edge) ─────────┐
Usuario ──► /_next/static · /uploads · /products · /_next/image (cache larga)
                     └────────────────────────┬─────────────────────────┘
                                              ▼
              Next.js 16 (ISR revalidate 30 · unstable_cache fu-products)
  ┌────────────┬────────────────┬───────────────┬────────────┬──────────┐
  ▼            ▼                ▼               ▼            ▼          ▼
cache.ts   search-index    image-pipeline   monitoring   analytics  rate-limit
settings/  local ⇄ Meili   thumb/card/hero  Sentry |     events →   contadores
products/  typo·synonyms   AVIF+WebP        ring buffer  GA4 MP ·   atómicos
search/…                                    | audit_logs  Mixpanel
  │
  ▼ Upstash (si hay env vars): contadores + sesiones + invalidaciones compartidas
  ▼ PostgreSQL Supabase (pooler 6543) · pgQuery escrituras · pgQueryRead → réplica
```

**Regla de oro**: todo funciona sin configurar nada (modo local) y se activa a producción solo con env vars.

---

## 2. Matriz de variables de entorno

Hoy **solo `DATABASE_URL` está ACTIVA** (backend local/Prisma). Las demás son
opcionales, **pendientes** de definir por entorno (staging → producción).

| Variable | Activa… | Se lee en | Si NO está definida (default) |
|---|---|---|---|
| `DATABASE_URL` | ✅ **ACTIVA** — conexión Prisma local | `src/lib/db.ts` | — (requerida) |
| `UPSTASH_REDIS_REST_URL` | ⏳ Caché/contadores Redis compartidos | `src/lib/cache.ts` | Backend `memory` (Map por proceso, TTL + LRU 50k) |
| `UPSTASH_REDIS_REST_TOKEN` | ⏳ Token REST (ambas URL+TOKEN requeridas) | `src/lib/cache.ts` | Ídem: backend `memory` |
| `SUPABASE_DB_URL` | ⏳ Backend datos Postgres (`DATA_BACKEND=postgres`) | `src/lib/pg.ts` · `data.ts` | Backend local / supabase REST según config |
| `SUPABASE_DB_REPLICA_URL` | ⏳ Réplica de lectura para `pgQueryRead` | `src/lib/pg.ts` | Lecturas caen al pool primario (transparente) |
| `PG_POOL_MAX` | ⏳ Tamaño del pool por proceso | `src/lib/pg.ts` | `max: 5`, idle 30 s |
| `MEILI_HOST` | ⏳ Motor Meilisearch (con `MEILI_API_KEY`) | `src/lib/search-index.ts` | Motor `local` en memoria |
| `MEILI_API_KEY` | ⏳ Clave de búsqueda Meilisearch | `src/lib/search-index.ts` | Motor `local` |
| `MEILI_ADMIN_KEY` | ⏳ Escritura: `syncSearchIndexToMeili()` | `src/lib/search-index.ts` | Sync deshabilitado (return false) |
| `MEILI_INDEX` | ⏳ Nombre del índice | `src/lib/search-index.ts` | `products` |
| `SENTRY_DSN` | ⏳ Sentry servidor (init + `onRequestError`) | `instrumentation.ts` · `monitoring.ts` | Ring buffer + `audit_logs` (`app.error`) |
| `NEXT_PUBLIC_SENTRY_DSN` | ⏳ Sentry browser | `instrumentation-client.ts` | SDK cliente no carga (0 overhead) |
| `SENTRY_ENVIRONMENT` | ⏳ Etiqueta de entorno | `instrumentation*.ts` | Usa `NODE_ENV` |
| `SENTRY_TRACES_SAMPLE_RATE` | ⏳ Muestreo de trazas | `instrumentation*.ts` | `0.1` |
| `GA4_MEASUREMENT_ID` | ⏳ Reenvío GA4 MP (con `GA4_API_SECRET`) | `src/lib/analytics-server.ts` | Eventos solo first-party |
| `GA4_API_SECRET` | ⏳ Secret MP de GA4 | `src/lib/analytics-server.ts` | Ídem |
| `MIXPANEL_TOKEN` | ⏳ Reenvío a Mixpanel | `src/lib/analytics-server.ts` | Ídem |

```bash
# Ejemplo .env.production (activación completa)
UPSTASH_REDIS_REST_URL=https://xxx.upstash.io
UPSTASH_REDIS_REST_TOKEN=AXX…
SUPABASE_DB_URL=postgresql://…pooler.supabase.com:6543/postgres
SUPABASE_DB_REPLICA_URL=postgresql://…pooler.supabase.com:6543/postgres
PG_POOL_MAX=10
SENTRY_DSN=https://…@o….ingest.sentry.io/…
NEXT_PUBLIC_SENTRY_DSN=https://…@o….ingest.sentry.io/…
SENTRY_ENVIRONMENT=production
GA4_MEASUREMENT_ID=G-XXXXXXX
GA4_API_SECRET=…
```

---

## 3. Caché (TTLs e invalidación)

### TTLs por namespace (`CACHE_TTL` en `src/lib/cache.ts`)

| Namespace | TTL | Contenido | Invalidación |
|---|---|---|---|
| `settings` | **1 h** | CMS completo (hero, textos, config) | `invalidateSettingsCache()` al guardar en `/admin` |
| `products` | **5 min** | Catálogo para listados/PDP | `invalidateCatalogCache()` al mutar catálogo |
| `search` | **5 min** | Índice de búsqueda reconstruido | `invalidateCatalogCache()` (incluye este ns) |
| `sessions` | **2 min** | `sid→alive`, `uid→snapshot` | `invalidateUser(uid)` tras mutar usuario |
| `sessions` (revocados) | **hasta 24 h** | Marcador `r:<sid>` de logout | Vence con la sesión |

### Cómo se invalida

Toda mutación admin llama a **`invalidateCatalogCache()`** (`src/lib/data.ts`):
invalida los namespaces `products` + `search` y ejecuta
`revalidateTag("fu-products")` sobre el Data Cache de Next (queries con
`unstable_cache` de `src/lib/cached-queries.ts`). Con Upstash la invalidación es
**por versionado**: se incrementa el contador `fu:ver:<ns>` en Redis (sin
SCAN/KEYS); las claves viejas caducan solas por TTL y las demás instancias
adoptan la versión nueva en ≤ 5 s. Todo es **fail-open**: si Redis falla, la
petición sigue contra DB y queda un warning.

### Verificación del criterio > 80 %

`GET /api/health` expone `cache.overall.hitRatio` y por namespace. Criterio:
**hit ratio global > 80 %** tras tráfico cálido.

```bash
curl -s https://mi-dominio.com/api/health | jq '.cache'
# {"backend":"upstash","overall":{"hits":…,"misses":…,"hitRatio":0.93}, …}
```

> Con backend `memory` las estadísticas son **por proceso** (cada instancia
> cuenta lo suyo); con Upstash el contenido y las invalidaciones se comparten
> entre instancias (los contadores hit/miss siguen siendo locales).

---

## 4. Búsqueda

### Motor local (`src/lib/search-index.ts`) — capacidades

- **Typo tolerance**: Damerau-Levenshtein sobre el vocabulario del catálogo (distancia 1 para tokens de 4–7 chars, 2 para 8+; penalización 0.55 en score).
- **Sinónimos ES** en ambos sentidos: `perfume=fragancia=colonia`, `dulce=gourmand=vainilla`, `mist=bruma`, `kit=set=cofre`…
- **Búsqueda por ingrediente**: "bergamota" encuentra la pirámide olfativa (campo `notas`, peso 6; `nombre` pesa 10).
- **Facets** sobre resultados: `familia`, `formato`, `categoria` (top) y 4 buckets de `precio`.
- **Autocomplete**: prefijos con boost 0.6 en el último token (navbar).

### Benchmark (criterio: 1000 productos < 200 ms)

Sobre el catálogo real + docs sintéticos hasta 1000:
**p50 3.9 ms · p95 9.27 ms · p99 12.3 ms · max 12.3 ms — 22/22 queries PASS ✔**.

```bash
bun run scripts/search-bench.ts   # exit 0 solo si max < 200 ms
```

### Migración a Meilisearch (catálogo > ~2000 SKUs o multi-región)

1. **Provisionar** Meilisearch (Cloud / host propio).
2. **Env vars**: `MEILI_HOST`, `MEILI_API_KEY` (búsqueda), `MEILI_ADMIN_KEY`
   (escritura), opcional `MEILI_INDEX=products`.
3. **Índice**: searchable con pesos nombre > notas > familia > categoría >
   formato; **facets `family`, `format`, `topCategory`**; sinónimos ES en
   Settings → Synonyms del dashboard.
4. **Sincronizar**: `syncSearchIndexToMeili()` (exportada de
   `src/lib/search-index.ts`) hace POST NDJSON del catálogo. Hoy **no está
   wired**: llamarla tras mutaciones de catálogo en `/admin` (fire-and-forget)
   o ejecutarla periódicamente (cron) tras cambios.
5. **Verificar**: `engine: "meilisearch"` en la respuesta de `/api/search`;
   ante fallo de Meili hay **fallback automático al motor local**.

---

## 5. CDN e imágenes

### Cloudflare — checklist

- [ ] DNS del dominio en **proxy naranja** (Proxied).
- [ ] Cache Rule: **Cache Everything** para `/_next/static/*` y `/uploads/*` (Edge TTL: honor origin — origen envía `max-age=31536000, immutable`).
- [ ] Cache Rule: `/products/*` y `/_next/image/*` → 30 días (`stale-while-revalidate=86400` en origen).
- [ ] **Bypass** de `/api/*` (origen envía `no-store`; el healthcheck nunca se cachea).
- [ ] "Respect origin Cache-Control" activo (no sobreescribir TTLs).
- [ ] Brotli + HTTP/3 activos; Rocket Loader **desactivado** (rompe hydrate).

**Alternativa Vercel Edge**: el Edge Cache respeta los headers de `next.config.ts` — no requiere reglas manuales, solo desplegar.

### Imágenes AVIF/WebP

Dos capas complementarias:

1. **Optimizer de Next** (`next.config.ts`): `images.formats = ["image/avif", "image/webp"]`,
   `minimumCacheTTL` 30 días; el navegador recibe AVIF según `Accept`.
2. **Pipeline de subida** (`/api/admin/upload` → `src/lib/image-pipeline.ts`, sharp): **thumb 200 px · card 600 px · hero 1200 px**, cada una en AVIF (q50) y WebP (q78); el original se conserva intacto. Respuesta:

```json
{ "ok": true, "url": "/uploads/aureum.jpg",
  "variants": { "thumb": { "url": "/uploads/aureum-thumb.avif", "webpUrl": "/uploads/aureum-thumb.webp" },
                "card": { "url": "/uploads/aureum-card.avif" }, "hero": { "url": "/uploads/aureum-hero.avif" } } }
```

Consumir `variants.card.url` en grids y `variants.hero.url` en hero/PDP;
combinable con `<picture>` usando `webpUrl` como fallback.

### Tips LCP

- El hero del home ya usa `priority` (preload) — no duplicar.
- Dimensiones explícitas (`width/height` o `fill` + `sizes`) → CLS ≈ 0.
- Servir `card` (600) en listados; `hero` (1200) solo en PDP/hero real.

---

## 6. Base de datos

- **Índices añadidos**: ver `docs/db-optimization.md` (productos por categoría/estado/familia, variantes/imágenes por producto, órdenes por usuario+estado+fecha, reseñas, subscribers, tabla `analytics_events`). Aplicados a Prisma con `bun run db:push`; **idempotentes en Supabase**.
- **Reparto de carga**: `pgQuery()` para escrituras (consistencia inmediata) vs **`pgQueryRead()`** para lecturas del storefront — enruta a la réplica si `SUPABASE_DB_REPLICA_URL` existe; si no, usa el primario (fallback transparente, cero cambios en callers).
- **Pool**: `PG_POOL_MAX` (default 5 por proceso), idle 30 s, conexión 15 s. Con N instancias: conexiones totales ≈ N × PG_POOL_MAX — mantener margen del límite de Supabase.
- **Pooler Supabase**: usar siempre el puerto **6543** (pgbouncer, modo transaction) en las URLs; no abrir pools directos al 5432.
- **SQL para Supabase**: ejecutar la sección final de `supabase/schema.sql` ("ANALYTICS ESCALABILIDAD: ÍNDICES + EVENTOS") en el SQL Editor — 100 % idempotente (`create … if not exists`), re-ejecutable en staging/producción.

---

## 7. Monitoring & uptime

### Activar Sentry

1. Crear proyecto Next.js en Sentry y copiar el DSN.
2. Definir `SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN` (el mismo) y `SENTRY_ENVIRONMENT=production`. El SDK servidor se inicializa en `instrumentation.ts`, el cliente en `instrumentation-client.ts`; ambos **gated por DSN** (sin variable, cero overhead). El hook `onRequestError` reenvía errores de route handlers / server components.
3. **Verificar**:

```bash
curl -s https://mi-dominio.com/api/monitoring/test-error | jq '.captured.channel'
# "sentry" → llegará el evento al proyecto de Sentry
# "local"  → DSN no activo en esa instancia
```

### Sin DSN (comportamiento actual)

`captureError()` guarda los últimos **50 errores** en un ring buffer en memoria
y escribe en `audit_logs` (action `app.error`, máx 1 cada 2 s) — visibles en
`/admin/auditoría` y en `GET /api/health` (`monitoring.recentErrors` últimos 5
+ `counters` de negocio como `ga4.forwarded`).

### Vercel Analytics + Speed Insights

Se activan automáticamente al desplegar en Vercel (panel → Analytics), sin env
vars ni código adicional.

### Healthcheck externo (BetterStack / UptimeRobot)

- [ ] Monitor HTTP a `GET https://mi-dominio.com/api/health`
- [ ] Esperado **200**; devuelve **503** si la DB falla (`ok:false`)
- [ ] Intervalo **60 s** + keyword `"ok":true` (evita falsos positivos de portales)
- [ ] Sin PII: seguro para monitores externos. Rate limit interno 30 req/min/IP.

```bash
curl -s https://mi-dominio.com/api/health | jq '{ok, db, cacheRatio: .cache.overall.hitRatio}'
```

---

## 8. Analytics del funnel

| Evento | Trigger | Origen |
|---|---|---|
| `add_to_cart` | Click en "Agregar" (PDP) | Cliente (`trackEvent`) |
| `checkout_start` | Inicio de checkout | Cliente |
| `checkout_complete` | Pedido confirmado | Servidor (route orders) |
| `newsletter_signup` | Suscripción aceptada | Servidor (route newsletter) |
| `search` · `product_view` | Búsqueda / vista PDP | Cliente |

- **Storage first-party**: todo persiste en `analytics_events` (dual-backend Prisma/Postgres, `props` JSON, sessionId anónimo) vía `trackServerEvent()` — nunca bloquea la respuesta.
- **Reenvío** (fire-and-forget): **GA4 Measurement Protocol** con `GA4_MEASUREMENT_ID`+`GA4_API_SECRET` (`non_personalized_ads: true`) y **Mixpanel** con `MIXPANEL_TOKEN`. Sin credenciales, todo queda local.
- **SessionId anónimo**: `fu_anon_sid` en localStorage (sin cookies de terceros) — cumple **LFPDPPP/GDPR** y hace de `client_id` en GA4 MP.
- **Consultar conteos**: `countAnalyticsEvents(days = 7)` de `src/lib/data.ts` (panel admin), o SQL directo:

```sql
select name, count(*) from analytics_events
where created_at > now() - interval '7 days' group by name order by 2 desc;
```

---

## 9. Performance budget

| Métrica | Objetivo | Implementado |
|---|---|---|
| **LCP** (3G) | < 2.5 s | Hero `priority`, ISR 30 s, AVIF, CDN immutable |
| **CLS** | < 0.1 | Imágenes con dimensiones, skeletons en drawers |
| **JS inicial** | < 200 KB | Dynamic imports (drawers/carousel/modal), fonts `display: swap` |

Lo sostienen: **ISR `revalidate = 30`** en home/categoría/PDP; `unstable_cache`
con tag `fu-products` (TTL 5 min de seguridad); caché namespaced de lib;
imágenes AVIF/WebP en 3 tallas; caché de 1 año para assets hasheados.

Verificación:

- **Lighthouse** (DevTools → modo navegación) en home, categoría y PDP; objetivo ≥ 90 Performance móvil.
- **Bundle analyzer**: placeholder futuro — `ANALYZE=true` con `@next/bundle-analyzer` aún no instalado; usar `next build --debug` o el tab "Build" de Vercel mientras tanto.

---

## 10. Runbook de picos (Black Friday / lanzamiento)

**T-7 días (preparación)**

- [ ] Definir `UPSTASH_REDIS_REST_URL` + `TOKEN` → contadores de rate limit, sesiones e invalidaciones **compartidos entre instancias**.
- [ ] Subir `PG_POOL_MAX` (p. ej. 5 → 10) según límite de conexiones de Supabase.
- [ ] Si hay réplica: definir `SUPABASE_DB_REPLICA_URL` y confirmar lecturas por `pgQueryRead`.
- [ ] Programar banners de campaña en `/admin/banners`: se **auto-activan** por su ventana `start_date`/`end_date` (`bannerIsActive`), sin deploy.
- [ ] Catálogo > 2000 SKUs → activar **Meilisearch** (§4) y sync inicial.
- [ ] Verificar monitores de uptime (§7) y proyección Sentry con test-error.

**T-0 (día del pico)**

```bash
# 1) Salud + hit ratio (criterio > 80% tras calentar)
curl -s https://mi-dominio.com/api/health | jq '{ok, db, cache: .cache.overall, rssMb: .process.rssMb}'

# 2) Pre-warm de cachés: top PDPs y categorías principales
for p in $(seq 1 20); do curl -so /dev/null "https://mi-dominio.com/producto/reserva-$p"; done
curl -so /dev/null https://mi-dominio.com/mujer
curl -so /dev/null https://mi-dominio.com/hombre

# 3) Benchmark de búsqueda
bun run scripts/search-bench.ts
```

- [ ] Observar `db.latencyMs` (< 100 ms sano) y `monitoring.errorsCount` plano.
- [ ] Escalar horizontalmente: con Upstash activo, nuevas instancias comparten sesión, rate limit y caché sin configuración extra.

**Rollback / contingencia**

- Upstash caído → **fail-open automático** a memoria por instancia (sin downtime; rate limit vuelve a ser por-nodo).
- Meilisearch caído → **fallback automático al motor local** en cada query.
- Réplica con lag → quitar `SUPABASE_DB_REPLICA_URL` y redeploy: `pgQueryRead` vuelve al primario.
- Mal rollout → redeploy del commit anterior (assets inmutables en CDN = rollback instantáneo); invalidar namespaces mutando el catálogo desde `/admin`.

---

## Changelog escalabilidad — 2026-11

Escalabilidad Sephora-grade: caché unificada (Upstash/memoria) con invalidación versionada, rate limiting atómico, sesiones cacheadas, motor de búsqueda local (p95 9.27 ms @ 1000 docs) con adaptador Meilisearch, pipeline de imágenes AVIF/WebP 3 tallas, Sentry + healthcheck, analytics first-party con reenvío GA4/Mixpanel e índices de DB — todo activable por env vars.
