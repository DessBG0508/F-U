# F&U Perfumes — Base de datos Supabase (ACTIVA)

La tienda guarda **todo** en **PostgreSQL de Supabase**. Estado actual
(verificado 26 nov 2026):

- Proyecto: `https://fjxopzaaqgcllqdeuzzz.supabase.co`
- Región: `us-west-2` (pooler transaction, puerto 6543)
- Conexión: directa por SQL vía `SUPABASE_DB_URL` en `.env`
  (la contraseña va URL-encoded: `&` → `%26`)
- TLS: **validación completa de certificado** con la CA raíz pública de
  Supabase (`PG_SSL_CA_FILE=./supabase/ca-root-cert.crt`)
- Schema: 29 tablas aplicadas, todas con **RLS activado**
- Datos migrados (scripts idempotentes): 14 categorías, 17 productos,
  47 variantes, 19 imágenes, 101 notas olfativas, 17 reseñas,
  2 colecciones, usuarios, pedidos, suscriptores, auditoría,
  consentimientos, analytics y site_settings
- Verificación end-to-end: pedido real creado desde la tienda
  (orden + pago anticipo 50% en MXN escritos en Supabase)

## Cómo decide el servidor dónde guardar

`src/lib/data.ts` elige el motor automáticamente, en este orden:

| Prioridad | Motor | Se activa con |
|---|---|---|
| 1 | **Postgres (Supabase)** ← actual | `SUPABASE_DB_URL` en `.env` |
| 2 | Supabase REST API | `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` |
| 3 | SQLite local (desarrollo) | sin variables de Supabase |

Si algún día desconectas Supabase (borras las variables), la tienda sigue
funcionando con la base local sin cambiar código.

---

## ¿Dónde están las claves API ahora? (dashboard nuevo)

Supabase movió las claves. Para encontrarlas:

**Project Settings → API Keys** (pestaña propia, ya no está dentro de
"Settings → API"). Ahí verás:

- `publishable` / `anon` — clave pública (solo frontend, no la usamos)
- `secret` / `service_role` — **clave secreta del servidor**
  (en el dashboard nuevo aparece como *Secret keys* con formato
  `sb_secret_...` o en *Legacy API keys* como `service_role` JWT)

**Para esta tienda NO hace falta ninguna clave API**: trabajamos por
conexión directa a PostgreSQL con la cadena del pooler, que es más simple
y no expone claves REST.

---

## Scripts útiles

```bash
# Probar la conexión a Supabase
bun run scripts/test-supabase-conn.ts

# Crear las 29 tablas + RLS (idempotente, ya ejecutado)
bun run scripts/apply-supabase-schema.ts

# Copiar TODO el catálogo + datos locales → Supabase (upsert, re-ejecutable)
bun run scripts/migrate-full-to-supabase.ts

# Solo el núcleo legacy (products/users/orders/subscribers)
bun run scripts/migrate-to-supabase.ts

# Verificar RLS (activo en todas las tablas + prueba negativa con anon key)
bun run scripts/verify-rls.ts

# Crear/regenerar el admin (contraseña SOLO por ADMIN_PASSWORD en .env —
# NUNCA en documentos ni en el repo)
bun run scripts/create-admin.ts
```

> Si ejecutas `create-admin.ts` después de migrar, actualiza el admin en la
> base **local**; para actualizarlo también en Supabase usa el panel o:
> `bun run scripts/create-admin.ts` y luego repite `migrate-to-supabase.ts`.

---

## Seguridad

- **RLS activado en las 29 tablas** y **sin políticas públicas** para
  `anon`/`authenticated` (deny-by-default): el navegador jamás toca la
  base directamente; todo pasa por las rutas API del servidor (Next.js),
  que es el único con la cadena de conexión.
- **Prueba negativa verificada**: la anon key (publicable) responde 0
  filas / deny al leer users, orders, audit_logs y site_settings vía
  PostgREST — `bun run scripts/verify-rls.ts`.
- TLS con **validación de certificado completa** contra la CA pública de
  Supabase (pg.ts `PG_SSL_CA_FILE`) — no se desactiva `rejectUnauthorized`.
- Contraseñas con **scrypt + salt** (nunca texto plano).
- Sesiones con cookie **httpOnly** firmada (HMAC-SHA256, `AUTH_SECRET`).
- La cadena de conexión vive solo en `.env` del servidor (fuera de git).
- Las credenciales de administrador se gestionan con `ADMIN_PASSWORD`
  en `.env` + `scripts/create-admin.ts` — rotadas desde /cuenta →
  Seguridad tras el primer login.

> Recomendación: la contraseña de la base se compartió por chat (más de
> una vez). Si prefieres rotarla: **Project Settings → Database → Reset
> database password**, y actualiza `SUPABASE_DB_URL` en `.env` (con `&`
> URL-encoded como `%26`).

---

## Panel de administración

Al iniciar sesión como administrador, `/cuenta` muestra el panel.
La cuenta `admin@fuperfumes.com` existe en Supabase (sembrada por
`schema.sql` + RBAC con rol superadmin). Su contraseña NO está en este
repositorio: se define con `ADMIN_PASSWORD` en `.env` vía
`scripts/create-admin.ts` y se rota desde /cuenta → Seguridad.

Métricas, gestión del estado de encargos, clientes y suscriptores — todo
leyendo y escribiendo en Supabase en tiempo real.

## Estructura del código

```
src/lib/pg.ts             → pool PostgreSQL (Supabase, solo servidor, TLS+CA)
src/lib/supabase.ts       → cliente REST alternativo (service role)
src/lib/data.ts           → capa de datos única (postgres|supabase|local)
src/lib/auth.ts           → hashing scrypt + cookie de sesión firmada
supabase/schema.sql       → DDL completo + RLS + RBAC (29 tablas)
supabase/ca-root-cert.crt → CA raíz pública de Supabase (validación TLS)
scripts/apply-supabase-schema.ts   → aplica schema.sql vía SQL
scripts/migrate-to-supabase.ts     → migra núcleo legacy → Supabase
scripts/migrate-full-to-supabase.ts→ migra TODO (catálogo + datos) → Supabase
scripts/verify-rls.ts              → verificación RLS + prueba negativa
scripts/test-supabase-conn.ts      → prueba de conexión
scripts/create-admin.ts            → crea/regenera el admin
```
