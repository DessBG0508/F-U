# SECURITY.md — F&U Perfumes

Auditoría y hardening de seguridad previos al lanzamiento público.
Última actualización: rotación de secrets MMXXVI (ver .env para la fecha).

---

## 1. Inventario de secrets (todos en `.env`, NUNCA en código)

| Variable | Uso | Rotación |
|---|---|---|
| `AUTH_SECRET` | Firma HMAC de cookies de sesión/pre-auth + clave AES-256-GCM del secreto TOTP | Rotada en la auditoría. Ver §2.1 |
| `ADMIN_PASSWORD` | Contraseña del admin, la usa `scripts/create-admin.ts` | Rotada en la auditoría (la anterior quedó expuesta en chat). Ver §2.2 |
| `ADMIN_EMAIL` | Identidad de la cuenta admin | Estable |
| `DATABASE_URL` | SQLite local (desarrollo) | Estable |
| `SUPABASE_DB_URL` | PostgreSQL de Supabase (SQL directo, backend prioritario) | Pendiente de activación. Ver §2.3 |
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | REST API de Supabase (backend alternativo) | Pendiente de activación |
| `TURNSTILE_SECRET_KEY` / `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile (anti-bot) | Opcional; ver §6 |

Reglas:
- `.env` nunca se sube a git. Los valores sensibles van entre comillas
  simples en `.env` (protege `#` y `&` del parser de dotenv/bash).
- No hay secrets en el código fuente ni en `supabase/schema.sql`
  (el hash del admin es un placeholder `:ADMIN_HASH` que
  `scripts/apply-supabase-schema.ts` sustituye con el hash local).

---

## 2. Runbook de rotación de secrets

### 2.1 `AUTH_SECRET` (cookie de sesión + cifrado TOTP)

```bash
# 1. Genera un nuevo secreto
openssl rand -hex 32
# 2. Edita .env → AUTH_SECRET=<nuevo>
# 3. Reinicia el servidor (bun run dev / restart del proceso)
```

Efectos:
- **Todas las sesiones quedan inválidas** (los usuarios tendrán que
  iniciar sesión de nuevo). Útil también como "kill switch" de sesión
  en una respuesta a incidentes.
- **El 2FA configurado se rompe**: los secretos TOTP están cifrados con
  AUTH_SECRET (AES-256-GCM). Tras rotar, cada ADMIN re-escanea el QR en
  su app autenticadora (el enrolamiento se fuerza automáticamente al
  iniciar sesión: `mfa: setup_required`). Diagnóstico: `bun run
  scripts/totp-code.ts` responde "no se pudo descifrar el secreto".

### 2.2 Contraseña del admin

Opción recomendada (desde el propio sitio): iniciar sesión → pestaña
**Seguridad** → *Cambiar contraseña* (aplica política fuerte y comprueba
HIBP; queda en audit log).

Opción operativa (rescate si se perdió el acceso):

```bash
# .env → ADMIN_PASSWORD='NuevaContraseña!Fuerte2026'
set -a && source .env && set +a
bun run scripts/create-admin.ts   # imprime el hash nuevo (HASH:…)
```

Si además usas Supabase, actualiza la fila admin con el HASH impreso o
re-ejecuta `bun run scripts/apply-supabase-schema.ts`.

### 2.3 `SUPABASE_DB_URL` (contraseña de la base de datos)

1. Supabase → Settings → Database → **Reset database password**.
2. Construye la URL con la contraseña URL-encoded (`&` → `%26`):

```
SUPABASE_DB_URL='postgresql://postgres.<ref>:<NUEVA_PASS>@aws-1-<region>.pooler.supabase.com:6543/postgres'
```

3. Reinicia el servidor. No hay sesiones propias que invalidar
   (la sesión vive en cookies F&U, no en Supabase).
4. Rota también el `SUPABASE_SERVICE_ROLE_KEY`:
   Settings → API → regenerate. (Es la llave que omite RLS.)

### 2.4 `TURNSTILE_SECRET_KEY` (si se activa anti-bot con claves)

Cloudflare → Turnstile → el widget → Rotate secret. Actualiza `.env` y
reinicia. Ver §6.

---

## 3. Controles implementados

### 3.1 Rate limiting (en memoria, sliding window — `src/lib/rate-limit.ts`)

| Ruta | Límite | Clave |
|---|---|---|
| `/api/auth/login` | 5/min | IP |
| `/api/auth/register` | 5/min | IP |
| `/api/auth/2fa/verify` | 5/min | IP |
| `/api/auth/change-password` | 5/min | IP |
| `/api/admin/*` | 60/min | id del admin |
| `/api/orders` (POST) | 10/min | IP |
| `/api/newsletter` (POST) | 5/min | IP |

Respuesta 429 con cabecera `Retry-After`. **Limitación conocida**: los
contadores viven en memoria del proceso — con múltiples instancias o
serverless conviene sustituir por `@upstash/ratelimit` + Redis
(misma interfaz: cambiar solo `src/lib/rate-limit.ts` y
`src/lib/admin-guard.ts`).

### 3.2 CSRF (`src/proxy.ts` + `src/lib/api-client.ts` + `src/lib/csrf.ts`)

- Doble envío: cookie `fu_csrf` (12 h, legible por JS) + cabecera
  `x-csrf-token` en TODAS las mutaciones `/api/*`; el proxy rechaza con
  403 `{error:"CSRF"}` si no coinciden.
- Verificación de `Origin` contra el host cuando el navegador la envía.
- El cliente centraliza todo en `apiFetch`, que obtiene el token de
  `GET /api/auth/csrf` y reintenta una vez si el token caducó.

### 3.3 Cabeceras de seguridad

- Estáticas (`next.config.ts` → `headers()`):
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: SAMEORIGIN`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: geolocation=(), microphone=(), camera=()`
- Dinámica (`src/proxy.ts`): `Content-Security-Policy` con **nonce por
  petición** (`script-src 'self' 'nonce-…' 'strict-dynamic'`,
  `frame-ancestors 'self'`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`). En `next dev` se añaden `'unsafe-eval'
  'unsafe-inline'` a script-src porque React Refresh/HMR lo exigen; en
  producción (`next build`) la política es estricta.
- **Antes del lanzamiento público**: si no hace falta embeber el sitio
  en ningún panel, endurecer embedding: `X-Frame-Options: DENY` y
  `frame-ancestors 'none'` (un cambio en `next.config.ts` y
  `src/proxy.ts`). Se dejó `SAMEORIGIN`/'self' para el panel de
  desarrollo. Verificar grado en securityheaders.com tras el deploy.

### 3.4 Sanitización de entradas (`src/lib/validation.ts`)

- `validateBody(req, schema)` con zod en TODAS las rutas mutantes:
  auth (login/register/2fa/change-password), orders, newsletter,
  admin (orders/products/settings/audit). JSON inválido o shape
  inesperado → 400 antes de la lógica de negocio.
- `saveSettings` acota el tamaño (≤200 KB) y normaliza con
  `mergeSettings` (whitelist).

### 3.5 Audit log (`audit_logs` + `src/lib/audit.ts`)

Eventos registrados (tabla `audit_logs` en los 3 backends):
`auth.login`, `auth.login_failed` (admin), `auth.register`, `auth.logout`,
`auth.2fa_enrolled`, `auth.password_changed`,
`admin.order_updated`, `admin.product_created`,
`admin.product_updated`, `admin.product_deleted`,
`admin.settings_updated` — con usuario, IP, user-agent y detalles JSON.

- Consulta con filtros por usuario/acción/fecha: pestaña **Auditoría**
  del panel admin (`GET /api/admin/audit`, solo ADMIN).
- Retención recomendada: ≥ 90 días. Limpieza futura con un cron que
  borre eventos antiguos si el volumen crece.

### 3.6 Sesiones (`src/lib/auth.ts` + `revoked_tokens`)

- Cookie `fu_session` firmada HMAC-SHA256, `httpOnly`, `sameSite=lax`,
  `secure` en producción, **maxAge 7 días**.
- **Renovación deslizante**: si la sesión lleva >12 h, `GET /api/auth/me`
  re-emite la cookie con nueva ventana de 7 días (mismo `sid`).
- **Invalidación en logout**: el `sid` se escribe en `revoked_tokens`
  y `getSessionUser` lo comprueba en cada petición autenticada
  (la copia robada de la cookie muere en el logout).
- Pre-auth 2FA: cookie `fu_preauth` de 5 minutos, solo permite
  completar el segundo factor; jamás concede sesión.

### 3.7 Política de contraseñas (`src/lib/password-policy.ts`)

- Mínimo 12 caracteres + mayúscula + minúscula + número + símbolo.
- Bloqueo local de ~150 contraseñas comunes (incluye variantes de F&U).
- **HaveIBeenPwned** (k-anonymity, solo sale del servidor el SHA-1
  truncado a 5 chars). Si la API no responde, falla abierto pero la
  estructura mínima ya está garantizada.
- Aplicada en registro, cambio de contraseña y `scripts/create-admin.ts`.
- Hash: scrypt (16 bytes salt, 64 bytes) `salt:hash`.

### 3.8 2FA TOTP para admin (`src/lib/totp.ts`, otplib)

- **Forzada**: una cuenta ADMIN sin 2FA no puede obtener sesión —
  el login devuelve `mfa:"setup_required"` + URI otpauth (QR en el UI)
  y la sesión solo se emite tras verificar el código
  (`POST /api/auth/2fa/verify`).
- Tolerancia ±1 paso (30 s). Secreto en Base32, cifrado en reposo con
  AES-256-GCM (clave derivada de AUTH_SECRET).
- Operativa: `bun run scripts/totp-code.ts [correo]` imprime el código
  vigente (pruebas E2E / incident response).
- Re-configurar 2FA (nueva app, secreto perdido): borrar
  `totp_secret`/`totp_enabled=false` del admin en la base de datos;
  el siguiente login fuerza el enrolamiento de nuevo.

### 3.9 Anti-bot (`src/lib/captcha.ts`)

- **Capa base (siempre activa, sin tracking)**: honeypot (`hp` debe ir
  vacío) + tiempo mínimo de relleno (`ft` ≥ 1200 ms) en
  login, registro, checkout y newsletter.
- **Cloudflare Turnstile** (gratuito, sin tracking, alternativa a
  reCAPTCHA): al definir `TURNSTILE_SECRET_KEY` +
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY` el widget se renderiza y el token se
  verifica server-side (`siteverify`). Alta:
  <https://dash.cloudflare.com/?to=/:account/turnstile>.

---

## 4. Checklist de aceptación

| Criterio | Estado |
|---|---|
| Sin secrets en código (solo `.env`) | ✔ |
| Rate limiting auth/admin | ✔ (memoria; Redis al escalar) |
| CSRF en mutantes | ✔ (proxy + apiFetch) |
| Cabeceras HSTS/CSP/XFO/nosniff/Referrer/Permissions | ✔ (CSP nonce estricto en producción) |
| zod en todas las mutantes | ✔ |
| Audit log con filtros en panel | ✔ |
| Sesión 7 días + sliding + revocación | ✔ |
| Política de contraseñas + HIBP | ✔ |
| 2FA forzada para admin | ✔ |
| Anti-bot en login/registro/checkout/newsletter | ✔ (honeypot; Turnstile al configurar claves) |
| `npm audit` sin high/critical | ver §5 |
| OWASP ZAP limpio | paso manual pre-deploy (§5) |
| securityheaders.com A+ | verificar tras deploy HTTPS (§5) |

---

## 5. Verificaciones previas al lanzamiento (manual)

```bash
# 1) Dependencias
npm install --package-lock-only && npm audit --production
#    (o con bun: bun pm audit si está disponible en tu versión)
# Corregir cualquier hallazgo high/critical antes de salir.

# 2) Cabeceras (deploy HTTPS real)
curl -sI https://tu-dominio/ | grep -iE 'strict-transport|content-security|x-frame|x-content|referrer|permissions'
# Revisar el grado en https://securityheaders.com (objetivo A+).

# 3) OWASP ZAP (baseline scan) contra el entorno de staging
docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py \
  -t https://staging.tu-dominio -r zap-report.html
# Revisar alertas: CSP, cookies (falta Secure si no hay HTTPS), etc.

# 4) Smoke test de seguridad
curl -s -o /dev/null -w '%{http_code}' -X POST https://tu-dominio/api/auth/login \
  -H 'Content-Type: application/json' -d '{}'   # → 403 (CSRF sin token)
```

---

## 6. Incident response (runbook)

### Detección
- Panel admin → **Auditoría**: filtrar `auth.login_failed` por usuario
  y fecha; eventos anómalos desde IPs desconocidas o ráfagas (rate
  limit los corta a 5/min por IP, pero vigila IPs rotativas).
- Alertas opcionales: proxy/gateway con log de 403/429.

### Contención (en orden, 5–15 min)
1. **Sesiones comprometidas** → rotar `AUTH_SECRET` (§2.1) y reiniciar.
   Todo el mundo re-inicia sesión; el atacante también.
2. **Cuenta admin comprometida** → rotar contraseña (§2.2) + revisar
   `audit_logs` de lo que hizo el atacante (pedidos/productos/settings).
3. **Ataque activo (flooding)** → mantener rate limiting; si supera la
   memoria, activar Turnstile (§3.9) y endurecer límites en
   `src/lib/admin-guard.ts` / `src/lib/rate-limit.ts`.
4. **Base de datos comprometida** → rotar `SUPABASE_DB_URL` y
   `SUPABASE_SERVICE_ROLE_KEY` (§2.3); regenerar claves de API.

### Erradicación y recuperación
- Revisar cambios del atacante: pestañas Productos/Configuración,
  tabla `audit_logs` (acciones `admin.*`) y revertir desde el panel.
- Forzar re-enrolamiento 2FA si hubo manipulación de credenciales.
- Rotar TODAS las secrets si hubo acceso al servidor (§2 completa).

### Lecciones aprendidas
- Documentar en este archivo la fecha, vector y cambios aplicados.
- Añadir al checklist lo que faltó detectar a tiempo.

---

## 7. Arquitectura de seguridad (resumen para el equipo)

```
Navegador ──(HTTPS/HSTS)── Caddy ── Next.js
                                   │
                 src/proxy.ts ─────┤ CSRF (Origin + double-submit)
                                   │ CSP con nonce por petición
                                   ▼
             Route handlers /api/* ── rate-limit (IP / admin)
                                   ── validateBody (zod)
                                   ── botGuard (honeypot + Turnstile)
                                   ── getSessionUser (cookie HMAC + sid
                                      no revocado en revoked_tokens)
                                   ── audit() en acciones admin/auth
                                   ▼
        data.ts → Postgres (Supabase) · Supabase REST · SQLite local
                  (scrypt para contraseñas · AES-256-GCM para TOTP)
```

---

## 8. RBAC granular — control de acceso por roles (MMXXVI)

Sistema de roles múltiples para escalar el equipo operativo. Reemplaza el
antiguo flag `isAdmin` por permisos por recurso/acción. **Los elementos sin
permiso se OCULTAN en la UI (nunca se deshabilitan)** y **todo intento
denegado se registra en `audit_logs`** (`rbac.access_denied`).

### 8.1 Modelo de datos

| Tabla | Contenido |
|---|---|
| `roles` | superadmin · admin · editor · finance · support · customer |
| `role_permissions` | `(role_id, resource, actions[])` con `resource ∈ {products, orders, users, subscribers, settings, audit_logs}` y `actions ⊆ {read, create, update, delete, export}` (CSV) |
| `user_roles` | `(user_id, role_id, assigned_by, assigned_at)` |

En el backend Postgres el seed crea las tablas EN CALIENTE
(`src/lib/data.ts → seedRbacPostgres`); en Supabase REST están en
`supabase/schema.sql` junto con políticas RLS alineadas vía
`auth.jwt() ->> 'rbac_role'` (función `public.fu_current_rbac_role()`).

### 8.2 Matriz de permisos (seed)

| Rol | products | orders | users | subscribers | settings | audit_logs |
|---|---|---|---|---|---|---|
| **superadmin** | RCUDX | RCUDX | RCUDX | RCUDX | RCUDX | RCUDX |
| **admin** | RCUD | RU | CRU | RD | RU | R |
| **editor** | RCUD (sin precios*) | — | — | — | — | — |
| **finance** | — | RUX | — | — | — | — |
| **support** | — | R | CRU | R | — | — |
| **customer** | — (comprador estándar) | | | | | |

R=read · C=create · U=update · D=delete · X=export
\* *editor trata el catálogo pero SIN precios: la API descarta
`price`, `comparePrice` y `sizes[].price` si el actor no pertenece a
{superadmin, admin, finance} (`canEditPrices`). El alta del editor deja el
precio a 0 y admin/finance lo fijan después.*

### 8.3 Reglas adicionales de superadmin

- Reasignar roles (`PATCH /api/admin/users` con `roles`) → SOLO superadmin.
- Asignar rol al crear usuario → SOLO superadmin.
- Eliminar usuarios (`users:delete`) → SOLO superadmin.
- Protecciones anti-bloqueo: nadie modifica sus propios roles; la cuenta
  primaria (`ADMIN_EMAIL`) mantiene sus roles; siempre existe ≥1 superadmin.
- `/admin/usuarios` (matriz checkbox) → solo superadmin; los demás ven una
  tarjeta de acceso denegado.

### 8.4 Helper de ruta (middleware de API)

```ts
// src/lib/rbac.ts — firma curry; la ruta SIEMPRE inspecciona el guard:
const guard = await requirePermission("products", "create")(req);
if (guard.response) return guard.response; // 401/429/403 ya auditado
// guard.user · guard.roles · guard.permissions · guard.can(resource, action)
```

Cada guard aplica: sesión válida → rate limit 60/min → resolución de
permisos (caché 30 s, `invalidateRbacCache(userId)` tras cambios) → 403 +
`audit_logs` si falta el permiso.

### 8.5 Cuentas iniciales (credenciales impresas una vez por el script)

| Cuenta | Rol | Alta |
|---|---|---|
| `admin@fuperfumes.com` | superadmin | seed automático (`assignInitialSuperadmin`) |
| `vendedor1@fuperfumes.com` | support | `bun run scripts/create-staff.ts` |
| `editor1@fuperfumes.com` | editor | `bun run scripts/create-staff.ts` |

Cada miembro cambia su contraseña temporal desde /cuenta → Seguridad
(política §6 aplicada). Para crear más miembros: /admin/usuarios →
«Nuevo miembro» (contraseña temporal + rol).

### 8.6 Rotación de un rol del equipo (runbook)

1. Identificar la cuenta en /admin/usuarios (solo superadmin).
2. Ajustar checkboxes → «Guardar roles». El cambio es inmediato
   (caché de permisos expira en 30 s máximo).
3. Revocar acceso total: desmarcar TODOS los roles (queda como cliente) y,
   si procede, eliminar la cuenta (botón/matriz o `DELETE /api/admin/users?id=`).
4. Verificar en Auditoría (`admin.roles_assigned`, `rbac.access_denied`)
   que los cambios y bloqueos quedaron registrados.
5. Si la cuenta fue comprometida: cambiar contraseña (§2.2) y forzar
   re-enrolamiento 2FA antes de reactivar cualquier rol.

### 8.7 Criterios de aceptación verificados

- [x] `admin@fuperfumes.com` → superadmin (seed).
- [x] `vendedor1@fuperfumes.com` → support: ve pedidos (read-only), NO edita
      productos (`POST /api/admin/products` → **403 + log**).
- [x] `editor1@fuperfumes.com` → editor: edita productos (sin precios), NO ve
      pedidos ni clientes (secciones ocultas y API → 403).
- [x] Todo intento denegado queda en `audit_logs` (`rbac.access_denied`,
      con recurso, acción, roles del actor e IP).

---

## 9. Compliance LFPDPPP/GDPR — privacidad operativa (MMXXVI)

Sede en México (LFPDPPP federal) + mercado LATAM/EU (RGPD). El aviso de
privacidad, las políticas legales y el sistema ARCO son **operativos**, no
placeholders. Referencia cruzada: Aviso de Privacidad `/legal/privacidad`
(v1.0), Términos `/legal/terminos`, Entrega `/legal/envios`, Devoluciones
`/legal/devoluciones`, Cookies `/legal/cookies`, Facturación
`/legal/facturacion`.

### 9.1 Sistema ARCO (LFPDPPP Art. 27-28, RGPD 15-21)

| Endpoint | Derecho | Efecto |
|---|---|---|
| `GET /api/privacy/access` | Acceso | Exportación JSON completa (titular, pedidos, consentimientos, solicitudes, suscripción) |
| `POST /api/privacy/rectify` | Rectificación | nombre/teléfono/correo (email único verificado) |
| `POST /api/privacy/cancel` | Cancelación | soft delete inmediato + confirmación por email + anonimización a 90 días |
| `POST /api/privacy/oppose` | Oposición | opt-out de marketing/newsletter (log inmutable) |

Cada llamada crea una fila en `privacy_requests` con tipo, estado, detalles,
`resolved_at`. SLA interno: **72 h** (la ley permite 20 días hábiles). Las
self-service se resuelven al instante; las revisadas en el panel quedan
PENDING hasta que el personal las resuelva (`/api/admin/privacy`).

### 9.2 Consentimientos (log inmutable)

- Tabla `consents` **append-only**: cada cambio crea fila nueva con
  `purpose` (essential/analytics/marketing/newsletter), `granted`, `ip`,
  `user_agent`, `version` del aviso. Nunca se actualiza ni borra.
- Banner de cookies **granular**: esenciales (siempre, base técnica),
  analíticas y marketing opt-in explícito; decisión persistida en
  localStorage `fu-cookies-consent-v2` + `POST /api/consent`.
- Newsletter **doble opt-in**: `POST /api/newsletter` → PENDING con token →
  correo de confirmación (Resend si `RESEND_API_KEY`; si no, enlace copiable
  desde el panel → Privacidad) → `GET /api/newsletter/confirm?token=…` →
  CONFIRMED + consentimiento `newsletter:true` registrado.

### 9.3 Retención y derecho al olvido

| Dato | Plazo | Acción |
|---|---|---|
| Pedidos | 7 años | eliminación posterior (obligación fiscal CFF) |
| Audit logs | 2 años | purga |
| Sesiones | 30 días | `revoked_tokens` expirados se borran; TTL cookie 7 días |
| Newsletter sin actividad | 24 meses | estado `RE_PERMISSION` (no se escribe sin nuevo consentimiento) |
| Cuenta cancelada | 90 días | **anonimización definitiva** (PII → nulos; pedidos conservados anonimizados para analytics agregado; roles/2FA revocados) |

Cron semanal: `bun run scripts/retention-cron.ts` (npm: `retention:purge`)
— programado lunes 06:00 America/Mexico_City; reporta por correo a
ADMIN_EMAIL y registra `privacy.retention_purge` en audit_logs. También
ejecutable a demanda (panel → Privacidad → «Ejecutar purga», superadmin).

### 9.4 Bloqueo de usuarios problemáticos

- `PATCH /api/admin/users { userId, blocked: true, blockReason }` — solo
  superadmin/admin (no support, no auto-bloqueo, nunca cuentas de dirección).
- Efectos: `getSessionUser` devuelve null (sesión muerta al instante), el
  login responde 403 con contacto y queda auditado (`auth.login_blocked`).
- Auditoría: `admin.user_blocked` / `admin.user_unblocked` con motivo.
- UI: pestaña Clientes → botón Bloquear/Desbloquear + badge.

### 9.5 Terceros declarados en el aviso

Supabase (BD gestionada, AWS us-west-2) · Resend (correo transaccional,
opcional) · Cloudflare Turnstile (anti-bot, opcional) · SAT (facturación).
Ninguno recibe datos para fines propios; no se venden ni ceden datos.
