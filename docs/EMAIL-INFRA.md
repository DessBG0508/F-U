# Infraestructura de Email — F&U Perfumes (Runbook)

> Guía operativa: cola durable, proveedores (Resend/Brevo), DNS fuperfumes.com
> (SPF · DKIM · DMARC), tracking, cumplimiento y criterios de aceptación.
> Vive en `src/lib/mail-queue.ts`, `src/emails/` y `prisma/schema.prisma`
> (bloque "INFRAESTRUCTURA DE EMAIL").

---

## 1. Arquitectura

Ninguna ruta envía correo directo: todas encolan vía `mail-notify.ts` →
`enqueueEmail()` y el worker hace el envío; un email nunca rompe el flujo.

```
  Rutas de la app (register · orders · reset-request · newsletter · privacy/cancel ·
  cart/ping · admin) ── llaman a mail-notify/enqueueEmail
        ▼
  mail-notify.ts ──► enqueueEmail()  (src/lib/mail-queue.ts)
        │  renderEmail() (src/emails/index.tsx) → subject + html + text
        ▼
  email_messages  ◄── COLA DURABLE en DB (EmailMessage, schema.prisma)
  │  status pending · next_attempt_at · snapshot html/text/payload
  │  (sobrevive reinicios: los pending se reprocesan al arrancar)
  ▼
  Worker en proceso (tick 5 s · BATCH 10 · claimDueEmails SKIP LOCKED)
        │  inyecta tracking + List-Unsubscribe (solo marketing)
        ▼
  ┌──────────────┬──────────────┬───────────────────┐
  ▼              ▼              ▼
Resend         Brevo          dev (sin credenciales)
transaccional  marketing      marca `sent` para preview
(pedidos,      (newsletter_   y reenvío — NADA se pierde,
 pagos, reset)  weekly, cart)  log `[mail:dev]`)
  │              │
  └──────┬───────┘
         ▼
  Tracking first-party (/api/e/…): pixel /api/e/o/[id].gif ·
  clic /api/e/c/[id] · baja /api/e/unsub (HMAC) → email_events
  (open | click | unsubscribe · userAgent + ip)
```

**¿Por qué cola en DB y no BullMQ?** En este despliegue no hay Redis; la cola
en `email_messages` cumple el mismo contrato (durable + reintentos + rate
limit + auditoría del snapshot HTML) sin infraestructura extra, y el timer
usa `unref()` (serverless-friendly). El swap a BullMQ está en §6.

---

## 2. Matriz de variables de entorno

Hoy **ninguna variable de email está ACTIVA** (solo `DATABASE_URL` lo está, ver `docs/SCALING.md`): todas están **pendientes**.

| Variable | Activa… | Se lee en | Si NO está definida (default) |
|---|---|---|---|
| `RESEND_API_KEY` | ⏳ **PENDIENTE** — proveedor transaccional (y fallback de marketing) | `src/lib/mail-queue.ts` · `src/lib/mailer.ts` | Provider `dev`: marca `sent`, log en consola; el email queda en `/admin/emails` para preview/reenvío — **nada se pierde** |
| `BREVO_API_KEY` | ⏳ **PENDIENTE** — proveedor marketing (`newsletter_weekly`, `abandoned_cart`) | `src/lib/mail-queue.ts` | Marketing cae a Resend si existe; si no, a `dev` |
| `MAIL_FROM` | ⏳ **PENDIENTE** — remitente transaccional | `mail-queue.ts` · `mailer.ts` | `F&U Perfumes <onboarding@resend.dev>` — **solo sandbox**; en producción debe ser `@fuperfumes.com` |
| `MAIL_FROM_MARKETING` | ⏳ **PENDIENTE** — remitente marketing | `src/lib/mail-queue.ts` | Hereda `MAIL_FROM` |
| `NEXT_PUBLIC_SITE_URL` | ⏳ **PENDIENTE** — URLs absolutas de los emails Y dominio de tracking (pixel/clic/baja) | `src/emails/index.tsx` (`siteBaseUrl`) | `http://localhost:3000` — en producción los enlaces/pixel apuntarían a localhost: **rompe tracking y baja** |
| `EMAIL_TRACK_TRANSACTIONAL` | ⏳ **PENDIENTE** — wrap de clics también en transaccionales | `src/lib/mail-queue.ts` | Solo el marketing trackea clics |

---

## 3. DNS — fuperfumes.com (SPF · DKIM · DMARC)

**Regla de oro**: los valores de esta sección son la FORMA esperada; los tokens
reales los genera cada proveedor. **Copiar SIEMPRE los valores que muestra el
panel** (Resend / Brevo), nunca de un doc.

### 3.1 Resend (transaccional)

1. Dashboard Resend → **Domains → Add Domain** → `fuperfumes.com` (la región elegida solo afecta al MX de bounces). Añadir los registros EXACTOS:
| Tipo | Nombre | Valor (forma esperada) |
|---|---|---|
| TXT (SPF) | `fuperfumes.com` | `v=spf1 include:amazonses.com ~all` (o el que Resend muestre) |
| CNAME ×3 (DKIM) | `resend1._domainkey` · `resend2._domainkey` · `resend3._domainkey` | `<token>.dkim.amazonses.com` (prefijo `resend…._domainkey` del panel) |
| MX (bounce) | `send.fuperfumes.com` | `feedback-smtp.<region>.amazonses.com` — prioridad **10** |
| TXT (SPF del subdominio bounce) | `send.fuperfumes.com` | `v=spf1 include:amazonses.com ~all` |

2. Pulsar **Verify** hasta ver los registros en verde.

### 3.2 Brevo (marketing)

1. Dashboard Brevo → **Senders, Domains & Dedicated IPs → Domains → Add a domain** → `fuperfumes.com`. Registros:
| Tipo | Nombre | Valor (forma esperada) |
|---|---|---|
| TXT (SPF) | `fuperfumes.com` | `v=spf1 include:spf.sendinblue.com ~all` |
| CNAME (DKIM 1) | `mail._domainkey` | `<valor1>.dkim.sendinblue.com` (del panel) |
| CNAME (DKIM 2) | `smtp._domainkey` | `<valor2>.dkim.sendinblue.com` (del panel) |
| CNAME (opcional) | tracking con marca ("Branded tracking") | `<cuenta>.tracking.sendinblue.com` |

> El CNAME de branded tracking es OPCIONAL: el wrap de clics ya es
> first-party (`/api/e/c/[id]` sobre el dominio propio).

2. Verificar en el panel (SPF + DKIM en verde) y dar de alta el remitente
   marketing (`MAIL_FROM_MARKETING`) como *sender* validado.

### 3.3 DMARC

Crear UN registro TXT en `_dmarc.fuperfumes.com` (objetivo final):

```
v=DMARC1; p=quarantine; rua=mailto:dmarc@fuperfumes.com; ruf=mailto:dmarc@fuperfumes.com; fo=1; adkim=s; aspf=s; pct=100
```

**Despliegue GRADUAL** (no subir directo a `quarantine`): empezar con
`v=DMARC1; p=none; rua=mailto:dmarc@fuperfumes.com; fo=1;` — solo observación
durante **2 semanas** (crear el buzón `dmarc@fuperfumes.com`). Cuando los
reportes rua muestren 100 % de envíos legítimos con DKIM/SPF alineados, subir
a `p=quarantine; pct=100; adkim=s; aspf=s` con `ruf`. Revisar los reportes
XML **semanalmente** (runbook §11).

### 3.4 Rotación DKIM anual (2048-bit)

1. **Calendarizar** recordatorio anual (heartbeat BetterStack o cron interno).
2. **Generar nueva clave 2048** en el proveedor (Resend y Brevo permiten
   regenerar DKIM) → devuelven CNAMEs con token nuevo.
3. **Añadir los CNAME NUEVOS** al DNS (conviven con los viejos), esperar el
   TTL y verificar: `dig CNAME resend2._domainkey.fuperfumes.com +short`.
4. **Activar la firma con el selector nuevo** en el proveedor.
5. **Retirar los registros viejos 2 semanas después**, solo cuando los
   reportes DMARC muestren la firma nueva validando.
6. **Regla dura**: nunca alta de clave nueva y baja de la vieja el mismo día.

### 3.5 Alineación (SPF/DKIM/DMARC)

- El FROM visible debe ser `@fuperfumes.com` en AMBOS proveedores:
  `MAIL_FROM="F&U Perfumes <no-reply@fuperfumes.com>"` y
  `MAIL_FROM_MARKETING="Círculo F&U <hola@fuperfumes.com>"`.
- `onboarding@resend.dev` es solo para sandbox local: con alineación estricta
  (`adkim=s; aspf=s`) ese remitente **fallaría DMARC** en producción.
- Un único registro TXT SPF por nombre (combina ambos includes
  `include:amazonses.com` + `include:spf.sendinblue.com`) o separa
  subdominios por proveedor; nunca dos TXT SPF en el mismo nombre.

### 3.6 Verificación mail-tester.com (10/10)

1. Copiar la dirección de test de mail-tester.com y disparar un email real (p. ej. registro → `welcome`) a esa dirección.
2. Checklist antes de dar por bueno el resultado:
   - [ ] SPF / DKIM / DMARC: 10/10, dominio `fuperfumes.com` alineado.
   - [ ] Sin imágenes `http://` (contenido mixto): todo `https://` absoluto.
   - [ ] Header `List-Unsubscribe` presente en marketing.
   - [ ] Texto plano incluido — la cola ya envía `text` alternative.
   - [ ] Enlace de baja funcional (un clic, sin login). Repetir el test
         desde AMBOS proveedores (transaccional + marketing).

---

## 4. Proveedores

| | **Resend** | **Brevo** |
|---|---|---|
| Plan free | 3.000 emails/mes | 300 emails/día |
| Uso | Transaccional: `welcome`, pedidos, pagos, estados, ARCO, `password_reset` | Marketing: `newsletter_weekly`, `abandoned_cart` |
| Rate limit implementado | 2 req/s (`cacheIncrWindow` ventana 1 s, contador compartido) | 290/día (margen sobre los 300 del plan free, contador por fecha ISO) |
| Al superar el límite | Respuesta `retryable: true` → **defer + backoff** (§6); nada se pierde | Ídem: el mensaje queda `pending` y reintenta con backoff |
| Errores HTTP | 429 / 5xx → reintento; 4xx de auth → `failed` directo | Ídem |

Selección (`sendEmail` en `mail-queue.ts`): marketing → Brevo si hay clave;
cualquier categoría → Resend si hay clave; sin credenciales → provider `dev`
(marca `sent`, log `[mail:dev]`). `src/lib/mailer.ts` es el envío legacy
(Resend REST directo, `sendMail`; sin proveedor devuelve `delivered: false`):
los flujos nuevos SIEMPRE pasan por la cola.

---

## 5. Plantillas

Registro único `renderEmail(id, vars)` en `src/emails/index.tsx`; un builder
por archivo en `src/emails/templates/<id>.tsx` (fallo explícito si faltan vars).

| id | Disparador | Categoría |
|---|---|---|
| `welcome` | Registro de cuenta (+ enlace verify, token 24 h) | transaccional |
| `order_received` | Estados `POR_ENCARGO` / `pendiente_pago` | transaccional |
| `payment_instructions` | Pedido con transferencia (datos bancarios + concepto) | transaccional |
| `payment_confirmed` | Estado `pago_confirmado` | transaccional |
| `payment_rejected` | Estado `pago_rechazado` (+ motivo) | transaccional |
| `order_in_production` | Estados `en_produccion` / `EN_TALLER` | transaccional |
| `order_ready` | Estado `LISTO` (recoger en taller) | transaccional |
| `order_delivered` | Estado `ENTREGADO` (+ pedido de reseña) | transaccional |
| `newsletter_welcome` | Doble opt-in del boletín (confirmar suscripción) | transaccional |
| `newsletter_weekly` | Digest semanal (solo CONFIRMED + `canReceiveMarketing`) | marketing |
| `abandoned_cart` | Carrito inactivo 1 h con email conocido (§8) | marketing |
| `password_reset` | POST `/api/auth/reset-request` (token 30 min) | transaccional |
| `arco_request` | Solicitud ARCO (ACCESS/RECTIFY/CANCEL/OPPOSE, SLA 3 días) | transaccional |
| `comprobante_received` | Estado `comprobante_subido` | transaccional |
| `account_cancelled` | Cancelación de cuenta atendida (ARCO CANCEL) | transaccional |

**Compatibilidad Gmail / Outlook / Apple Mail**: HTML de React Email con tablas
anidadas + inline styles + bloque `@media (prefers-color-scheme: dark)` en
`src/emails/layout.tsx` (paleta pearl/ink/gold). Vista previa: `/admin/emails`
→ pestaña Emails → icono **"Ver el HTML enviado"** (abre
`/api/admin/emails/preview?id=…`, el snapshot HTML exacto que se envió).

---

## 6. Cola y reintentos

Estados de `email_messages.status`: `pending` → `sent` | `failed` |
`cancelled`; la fila guarda snapshot completo (html/text/payload) para
preview y reenvío; `attempts`/`maxAttempts` (default 5) + `next_attempt_at`
gobiernan el reintento.

- **Backoff EXACTO**: 1 min → 5 min → 30 min → 2 h (`BACKOFF_MS`); al 5.º
  intento fallido → `failed` con el error (400 chars) visible en el panel.
- **BATCH 10** por tick · **tick 5 s**; `enqueueEmail` dispara un tick
  inmediato fuera del timer (criterio "welcome < 30 s"). Claim atómico con
  `FOR UPDATE SKIP LOCKED` (índice `(status, next_attempt_at)`, multi-instancia).
- **Rate limits** (§4): al superarlos el mensaje NO se cancela, se difiere con
  backoff. Nota: con la ventana diaria de Brevo, 5 intentos (~2 h 38 m de
  span) pueden agotarse el mismo día → reenvío manual al día siguiente (§11).
- **Errores no retryable** (400/401 del proveedor, clave ausente) → `failed`
  directo sin backoff.
- **Cancelación / reenvío manual**: POST `/api/admin/emails` `action=cancel`
  → `cancelled`; `action=resend` → vuelve a `pending` con
  `next_attempt_at=ahora` + tick inmediato (ambos en `audit_logs`).

### §Cola BullMQ

Cuando exista `REDIS_URL` y el volumen lo justifique, migrar SIN tocar las
rutas de la app:

1. Crear un **mini-service** (o worker del mismo repo) con `bullmq` + `ioredis` leyendo la misma `DATABASE_URL`.
2. Mover `processDueEmails` a un **Worker de BullMQ** (cola `email:send`) con los MISMOS
   reintentos: `attempts: 5`, backoff `[1min, 5min, 30min, 2h]` (custom) y limiter
   `max: 2, duration: 1000` para Resend; para Brevo agrupar por día (`groupId` + contador).
3. **Conservar `email_messages` como registro de auditoría** (insertar en `enqueueEmail`,
   parchear estado desde el worker) **o** usar solo Redis y exportar los `sent/failed` a DB.
4. Mantener `enqueueEmail` como **única API**: inserta en DB y encola el job en BullMQ en vez de llamar `tickWorker`. Las rutas no cambian.
5. El escaneo de carritos abandonados (§8) pasa a un **repeatable job** BullMQ (cada 1 min) con la misma lógica de `processAbandonedCarts`.

---

## 7. Tracking y cumplimiento

- **Pixel de apertura**: la cola inyecta `<img src="{base}/api/e/o/[id].gif">`
  (GIF 1×1, `no-store`) en todo email que sale por la cola; evento `open`
  solo si el mensaje existe (anti-abuso). El wrap de CLICS solo aplica a
  marketing por defecto; `EMAIL_TRACK_TRANSACTIONAL=1` también en transaccionales.
- **Wrap de clics**: `/api/e/c/[id]?u=<url>` registra `click` y redirige 302. **Anti
  open-redirect**: solo URLs del origin propio (`siteBaseUrl`); el enlace de baja nunca se
  intercepta y recibe `&ref=<id>`: la baja queda **atribuida al email que la generó**.
- **List-Unsubscribe**: header `<{unsubscribeLink}>` en todo email de
  marketing (mejora deliverability, requisito Gmail/Yahoo 2024+).
- **Baja en un clic** (`GET /api/e/unsub?e=<b64email>&t=<hmac>[&ref=]`):
  HMAC-SHA256 con `AUTH_SECRET` + `timingSafeEqual` — nadie puede dar de baja
  un email ajeno editando la URL; rate limit 20/min/IP; sin login. Al
  confirmar: 1) `consents` — **log INMUTABLE** `newsletter granted=false`
  (ip, ua, version); 2) `subscriber` → estado **RE_PERMISSION**; 3)
  `email_events` → evento `unsubscribe` si viene `ref` válido.
- **CAN-SPAM**: pie con dirección física — hoy es placeholder "Taller F&U,
  Ciudad de México" en `src/emails/layout.tsx`: **REEMPLAZAR por la dirección
  real antes de lanzar**.
- **GDPR / LFPDPPP**: doble opt-in (PENDING → confirm → CONFIRMED),
  consentimiento verificable en `consents`, baja efectiva inmediata; los
  correos esenciales de pedido no se cancelan por la baja.

---

## 8. Carrito abandonado

1. **Ping del cliente**: `site-shell.tsx` hace POST `/api/cart/ping` con
   **debounce 12 s** al cambiar el carrito. Rate limit 30/min/IP.
   `itemsCount 0` → `convertCartPing` (marcado convertido: nunca se envía).
2. **Solo con email de sesión**: si hay sesión, `sid="user:<uid>"` + email;
   carrito anónimo se registra con `email=null` y el worker lo ignora.
3. **Escaneo**: cada 12 ticks (~1 min), `listAbandonedCarts(1 h, dedup 24 h)` selecciona
   carritos con email, `converted_at` nulo, `updated_at` ≤ ahora − 1 h y
   `last_email_at` nulo o ≤ ahora − 24 h (límite 20 por pasada).
4. **Envío**: `enqueueEmail("abandoned_cart", …)` (máx 6 items + total) y
   `markCartEmailSent` fija `last_email_at` (**dedup 24 h**). Modelo `CartPing`.

---

## 9. Panel /admin/emails

- **Qué muestra**: stats globales (`emailStats`) + histórico de mensajes con
  filtros `status` / `template` / `to` / `orderId`, paginación y contadores
  `opens`/`clicks` (lista ligera, sin HTML).
- **Permisos RBAC**: lectura `subscribers:read`; acciones `subscribers:update`
  (cada acción queda en `audit_logs`).
- **Acciones**: **Preview** ("Ver el HTML enviado" → `GET /api/admin/emails/preview?id=…`,
  snapshot exacto) · **Reenviar** (reencola `pending` + tick inmediato) · **Cancelar**
  (un pendiente) · **Digest semanal** (`sendWeeklyDigest()` encola `newsletter_weekly` solo
  a CONFIRMED con `canReceiveMarketing`; la cola respeta el límite diario Brevo).

---

## 10. Criterios de aceptación — cómo verificarlos

| Criterio | Verificación concreta |
|---|---|
| **Welcome < 30 s** | `curl -X POST localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"test@fuperfumes.com","password":"Str0ng!Pass","name":"Test"}'` → abrir `/admin/emails` → fila `welcome` `sent` con `sentAt − createdAt < 30 s` (el enqueue dispara tick inmediato). Sin `RESEND_API_KEY`: estado `sent` con provider `dev`. |
| **Cambio de estado < 60 s** | Desde el admin cambiar el estado de un pedido (p. ej. `pago_confirmado`) → `/admin/emails` filtrar por `orderId=<FU-…>` → email de la plantilla correspondiente en `sent` en < 60 s. |
| **Unsubscribe persiste en consents** | Abrir preview de `newsletter_weekly`, copiar la URL de baja y visitarla → verificar en DB: fila nueva en `consents` (`newsletter`, `granted=false`), subscriber en `RE_PERMISSION`, evento `unsubscribe` en `email_events` con `messageId` del email origen (`ref`). |
| **Plantillas en Gmail / Outlook / Apple Mail** | Enviar test real a cuentas de Gmail, Outlook.com y iCloud; además abrir `/api/admin/emails/preview?id=…` en cada cliente/navegador. Comprobar: tablas sin desarmarse, dark mode legible, CTA clicables, sin contenido mixto. |
| **mail-tester 10/10** | Con DNS de §3 verificado: enviar email real a la dirección de mail-tester y recorrer el checklist §3.6 (SPF/DKIM/DMARC, List-Unsubscribe, text plano, imágenes https). Repetir con remitente transaccional Y marketing. |

---

## 11. Runbook de incidentes

- **Emails fallidos** (`failed` tras 5 intentos): `/admin/emails` → filtro
  `status=failed` → leer `error` (p. ej. `resend HTTP 401` = API key revocada;
  `rate-limit brevo` = límite diario) → corregir la causa → acción
  **Reenviar** (reencola con tick inmediato; la acción queda auditada).
- **Entrega lenta** (`pending` con `next_attempt_at` futuro): verificar rate limit del
  proveedor (`2/s` Resend, `290/día` Brevo) — el defer es normal, no incidente. Verificar
  `NEXT_PUBLIC_SITE_URL` (si apunta a localhost, el tracking y la baja fallan silenciosos).
  Si los 5 intentos se agotaron en el mismo día (ventana Brevo), reenvío manual al día siguiente.
- **Phishings / suplantación de dominio**: revisar los reportes **rua DMARC** en
  `dmarc@fuperfumes.com` (XML semanal); si hay envíos no alineados desde terceros →
  endurecer `p=quarantine` → `p=reject`.
- **Rotación DKIM calendarizada**: recordatorio anual (§3.4); **nunca** alta
  y baja el mismo día; retirar la clave vieja tras 2 semanas de reportes limpios.

---

*Changelog email — 2026-11: cola durable + worker + tracking + 15 plantillas + DNS fuperfumes.com documentados.*
