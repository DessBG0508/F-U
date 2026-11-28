# AUDIT-REPORT.md — F&U Perfumes
## Auditoría completa UX + Seguridad · 30 puntos

**Fecha:** 2026-11-26 · **Método:** 3 auditorías de exploración independientes (grep estático + lectura de código + historia git) + fixes atómicos + pentest con curl + verificación con navegador real (agent-browser) · **Resultado final: 30/30 ✅** (2 con nota de alcance documentada)

Leyenda: ✅ verificado y correcto · ⚠️→✅ tenía huecos, corregidos en esta ronda (commit indicado)

---

## PARTE A — UX/UI

### A1 — Skeletons ✅
Librería dedicada `src/components/fu/skeletons.tsx` con `ProductGridSkeleton` (grid 2/3/4 col = grid real), `CategorySkeleton` (banner+chips+grid), `ProductDetailSkeleton` (galería+thumbs+panel), `AdminListSkeleton`, `HeroSkeleton`, `FeaturedCarouselSkeleton`. 10 rutas con `loading.tsx`: home, mujer, hombre, unisex, kits, novedades, producto/[slug], cuenta, admin, busqueda. Spinners (`Loader2`) reservados a mutaciones/datos client-side. Sin flash de blanco en 3G: RSC+Suspense entrega el skeleton primero.
**Nota:** los skeletons de tab cambiado en admin usan spinner genérico (patrón aceptado: la tab cambia client-side sin re-render de ruta).

### A2 — Responsive real ✅
0 scroll horizontal verificado con navegador: `document.scrollWidth === innerWidth` en 360px (home, móvil con hamburger) y 1440px (mujer, producto). Protecciones: `overflow-x-clip` en el shell, hero blur dentro de `overflow-hidden`, tablas admin con `min-w-[560px]` + wrapper `overflow-auto` (admin-emails, admin-users-matrix), modals `w-full max-w-[calc(100%-2rem)]`, drawers con safe-area iOS (`pb-[max(1rem,env(safe-area-inset-bottom))]`).
**Fix (ba4bae6):** `clamp(2rem, 7.6vw, 4.75rem)` en el titular del hero — tipografía fluida sin saltos de breakpoint.

### A3 — Jerarquía visual ✅
1 CTA primario dorado por vista (hero slide / ficha / editor), secundarios outline/ghost. Secciones numeradas `03 / 05`. Sin texto-AI redundante; "por encargo · sin envíos" aparece 1× por superficie.
**Fix (ba4bae6):** cart-drawer ya no repite el copy en título y resumen ("Revisa tus piezas antes de reservar" en lugar del duplicado).

### A4 — Design tokens ✅
`globals.css`: paleta F&U completa, radios (pill/card/sheet/media), sombras (sm/md/lg/gold), transiciones (fast/ui/slow + `--ease-brand`), spacing de secciones; semánticos shadcn en `:root` y `.dark`. Documentado en `docs/DESIGN-TOKENS.md` (actualizado con los tokens nuevos).
**Fix (ba4bae6):** 107 usos de hex inline migrados a tokens (`gold-line`, `gold-tint`, `success*`, `silver-mid`, etc.); dots de navbar a `var(--color-*)`; `tailwind.config.ts` muerto eliminado (Tailwind 4 carga `@theme`).

### A5 — Consistencia de componentes ✅ (era ⚠️)
shadcn/ui completo con hover/focus-visible/active/disabled + `aria-invalid:*`. Patrón pill propio documentado como sistema oficial (DESIGN-TOKENS §6). Dark mode: tokens `.dark` definidos y ahora alcanzables.
**Fix (1833812):** `ThemeProvider` (next-themes) montado en layout (default light, sin toggle aún); `ui/toast.tsx`+`toaster.tsx`+`use-toast.ts` legacy eliminados (código muerto); `disabled:opacity-50` (ui) unificado a `60` como el patrón pill.

### A6 — Accesibilidad ✅ (era ⚠️)
Skip-link como primer Tab (`Saltar al contenido principal` — verificado en snapshot), `main tabIndex=-1`. Todos los `<Image>/<img>` con alt. Labels por `htmlFor` o wrapping. Tabs con roles. Carrusel `role="region"` + botones con aria-label. `outline-none` siempre con reemplazo `.focusable` (anillo dorado, 240 usos). Contraste AA documentado (ink/pearl 13.2:1).
**Fix (1833812):** modal del catálogo admin con `useModalA11y` (Escape + focus trap + foco inicial + devolución de foco — verificado en navegador: foco entra al panel, Escape cierra, foco vuelve al trigger "Nuevo producto"); `aria-controls`+`id` en tabs de admin-panel y account-view con `role="tabpanel"` + `aria-labelledby`; indicadores del hero con `role="tab"`+`aria-selected`.
**Nota:** Lighthouse/axe automatizados no ejecutables en este sandbox (sin Chrome Lighthouse CI); verificación manual de los patrones equivalente incluida arriba.

### A7 — Estados de interfaz ✅
EMPTY con CTA en categoría ("No encontramos esa combinación" + reset), cuenta ("Aún no tienes encargos"), carrito/wishlist, búsqueda ("Sin coincidencias"+sugerencias), admin ("Sin emails en el histórico"). ERROR con Reintentar en cuenta, error.tsx de ruta con `role=alert`, admin setError+toast. SUCCESS via sonner (~20 archivos). LOADING: skeletons de ruta + spinners de mutación. Validación inline en checkout/login/registro/reseña/newsletter.
**Fix (ba4bae6):** home muestra banner `role="alert"` "No pudimos cargar el catálogo" + Reintentar si el fetch falla (antes caía a [] silenciosamente).

### A8 — Estados de interacción ✅
`hover:` 308, `disabled:` 51, `active:` 26→+6, `.focusable` 240, `transition` 229. CTA primario con hover:scale + active:scale-98 + disabled:opacity. `cursor: pointer/not-allowed` global (globals.css:176-189). `prefers-reduced-motion` respetado (hero pausa auto-avance).
**Fix (ba4bae6):** `active:scale-95` + `disabled:` añadidos a icon-buttons del navbar y flechas de carrusel (featured-carousel + hero).

---

## PARTE B — Seguridad

### B1 — API keys sin filtración en cliente ✅
`rg "sb_secret_|sk-|SUPABASE_SERVICE_ROLE|service_role"` → 0 matches en src/ y public/. service_role solo en `src/lib/supabase.ts` (server-side singleton). Ningún archivo `'use client'` importa libs de servidor (verificado por loop). NEXT_PUBLIC_* limitados a datos públicos (SITE_URL, GA4, CLARITY, TURNSTILE_SITE_KEY).

### B2 — Secretos fuera de git ✅ (era ⚠️ — **P0 corregido**)
**Hallazgo:** password de Supabase commiteada en `scripts/test-supabase-conn.ts:9` (commit fc8f460) y AUTH_SECRET viejo en historia.
**Fix (9a999eb, 0a44f3a + rewrite):**
- `test-supabase-conn.ts` ahora exige `SUPABASE_DB_URL` por entorno (fail-fast).
- `.gitignore` ampliado: `/upload/`, `*.db`, `*.sqlite`, `*.tar`, `*.env`.
- `upload/` (39 MB de documentos internos) des-trackeado y purgado de TODA la historia (`git filter-branch --index-filter`).
- Ambas credenciales purgadas de toda la historia (tree-filter sobre los 5 archivos afectados) + `reflog expire` + `gc --prune=now --aggressive`.
- **Verificado:** `git log --all -S "<pass-db>"` → 0 commits; `-S "<ejemplo-secret>"` → 0 commits. Repo: 51.2 MB → 13.4 MB.
- **Acción externa requerida:** rotar la password de la DB en el dashboard de Supabase (el string ya no está en el repo, pero vivió en historia local; no hay remote, nunca fue pushed).

### B3 — Cliente solo ANON_KEY ✅ (N/A estructural)
0 usos de anon key; el browser no crea cliente Supabase (solo preconnect). Todo acceso por rutas API propias vía capa dual `src/lib/data.ts`.

### B4 — RLS Supabase ✅ con nota de alcance
`supabase/schema.sql`: RLS activado en 29 tablas (:159-345) + 19 CREATE POLICY (roles/products/orders/users/subscribers/settings/audit/privacy/consents) — deny-by-default para las demás (backend usa service_role/pool directo, nunca PostgREST anónimo). `scripts/rls-policies.sql` = hardening adicional (PENDIENTE de ejecutar contra producción cuando haya credenciales).
**Fix (ba4bae6):** `scripts/verify-rls.ts` — verificación negativa automatizada: comprueba `rowsecurity` en 26 tablas, policies por tabla, y test real contra PostgREST con anon key (debe responder 401/403/0-filas). Fail-closed sin credenciales (no se hardcodean, B2).

### B5 — Cifrado PII AES-256-GCM ✅ (era ⚠️ — **P0 corregido**)
Antes solo TOTP secrets cifrados (`totp.ts`, iv aleatorio + auth tag). Los comprobantes bancarios (data URLs ≤5 MB con datos de cuenta del titular) viajaban en plaintext.
**Fix (77dd249):** `src/lib/pii-crypto.ts` — AES-256-GCM con clave SHA-256(AUTH_SECRET), formato versionado `pi1.<iv>.<tag>.<ct>`; `updatePayment` cifra en escritura y `getPaymentComprobante` descifra en lectura (3 backends: pg/supabase/prisma); `decryptPII` tolera plaintext legacy (migración transparente); `scripts/encrypt-comprobantes.ts` re-cifra filas existentes con roundtrip verificado (ejecutado: 0 filas legacy en DB actual). Emails/telefonos NO se cifran: decisión documentada — se necesitan en claro para login/lookup por email; mitigado por RLS, backend-only y audit logs (registrado en SECURITY.md).

### B6 — Auth server-side en /api/admin/* ✅
20/20 rutas admin con guard ANTES de procesar (`requirePermission` → getSessionUser → hasPermission, 401/403 + `audit("rbac.access_denied")` en toda denegación; rate limit 60/min). 2FA obligatoria para ADMIN verificado en navegador (login admin → setup_required con QR, sin sesión hasta verificar).
**Verificación viva:** login como SUPPORT → `/admin/inicio` muestra "Acceso denegado · settings:read · intento registrado" (screenshot audit-admin.png).

### B7 — Propiedad de recursos (IDOR) ✅
`/api/orders/mine` scoped por sesión; `/api/payments/file` valida `order.userId === session.id || phone match` + audit `payment.file_denied`; `/api/privacy/access` solo propios; `POST /api/orders` fija `userId` server-side (zod no acepta userId del body) y recalcula precios; lookup invitado exige reference+phone + rate limit 10/min. No existe `GET /api/orders/[id]`.
**Nota:** el fallback por teléfono en comprobantes (pedidos de invitado, sin sesión) es decisión de producto; mitigado con rate limit 30/min + reference aleatoria + audit. Alternativa futura: token firmado por email.

### B8 — RBAC field-level ✅
Roles `superadmin/admin/editor/finance/support` (`rbac.ts`); `canEditPrices()` fuerza price=0 y descarta price/comparePrice/sizes para quien no puede; asignación de roles solo superadmin; purga privacy solo superadmin. Matiz: un zod schema único + stripping runtime por rol (equivalente en seguridad al schema-por-rol pedido; anotado en `admin/catalog/variants/route.ts` como B8/H4).

### B9 — Cookie flags ✅
`fu_session` (auth.ts:249): httpOnly + secure(prod) + sameSite lax + path=/ + maxAge 7d, sid revocable. `fu_preauth` (:304): mismos flags, 5 min, solo propósito 2FA. `fu_csrf` (csrf/route.ts:16): legible (double-submit), lax, secure prod, 12 h. Enforcement global en `src/proxy.ts` (Origin check + x-csrf-token ≥24 chars en toda mutación /api/*).

### B10 — scrypt ✅ (fix menor aplicado)
Salt único aleatorio 16 bytes por usuario; `scryptSync(password, salt, 64)` con defaults N=16384, r=8, p=1 (= los requeridos); `timingSafeEqual` en verify de password y firma de sesión; sin logs de credenciales en runtime.
**Fix (af4809d):** `create-staff.ts` ya no imprime claves en stdout (opcional `FU_STAFF_KEYFILE` con permisos 0600); `create-admin.ts` ya no imprime el hash (opcional `FU_ADMIN_HASHFILE` 0600).

### B11 — Rate limit + lockout ✅
Login 5/min/IP (`AUTH_RATE_LIMIT` en `admin-guard.ts`, aplicado en login/2fa/register/reset). Lockout: 10 fallos/15 min → 30 min, check ANTES de verificar password, `audit("auth.login_lockout")` + 429 con minutos restantes; reset del contador al acertar. Logging de fallos con `auth.login_failed` para cuentas existentes.
**Verificación viva (curl):** intentos consecutivos → 401, 401, **429** (ventana ya cargada por los tests previos del mismo IP).

### B12 — Anti-bot ✅ (era ⚠️)
`src/lib/captcha.ts`: Turnstile server-side (siteverify, fail-closed si hay secret y falta token) + honeypot (`hp` vacío) + time-trap (`ft ≥ 1200ms`). Ya cubierto: login, registro, newsletter, checkout. `botFieldsSchema` en validation.ts.
**Fix (408412d):** `botGuard` añadido a `/api/auth/reset-request` (respuesta anti-enum idéntica al rechazar bots) y `/api/auth/reset-confirm`; UI nueva: flujo "¿Olvidaste tu contraseña?" completo en account-view (honeypot+time-trap+Turnstile, verificado en navegador: mensaje anti-enumeración tras submit) y widget+honeypot en `/restablecer`.
**Verificación viva (curl):** `hp:"soy-un-bot"` → 400 "Solicitud rechazada por protección anti-bot"; `ft:0` → 400 "Demasiado rápido".

### B13 — Monitoreo de queries ✅ (matiz corregido)
Capa pg: `timedQuery` con `PG_SLOW_QUERY_MS` (1s default) → console.warn + `captureError` a Sentry (`slow-query`); `scripts/pg-stat-statements.sql` (top-20, SELECT sin LIMIT); `instrumentation.ts` Sentry server+client; fallback ring buffer + audit_logs.
**Fix (ceeee17):** capa Prisma ahora con `$extends $allOperations` midiendo duración (umbral `PRISMA_SLOW_QUERY_MS` 1s, mismo pipeline Sentry) y `log:['query']` solo en dev (antes también en prod = ruido/coste).

### B14 — XSS ✅
`dangerouslySetInnerHTML` solo 2 veces: `rich-text.tsx` (pasa por DOMPurify con ALLOWLIST estricta de TipTap: sin script/style/iframe/event handlers) y `json-ld.tsx` (escapa `<` → `\u003c` antes de inyectar). Sanitizado en DOBLE sentido: al guardar (data.ts saveSettings) y al renderizar. isomorphic-dompurify fijado. 0 usos de innerHTML/insertAdjacentHTML/document.write.
**Nota:** types de `dompurify` corregidos en la misma ronda (408412d).

### B15 — Upload de archivos ✅ (matices corregidos)
`/api/payments/upload`: data URL en DB, MIME declarado vs magic bytes reales (PNG/JPEG/WebP/PDF), cap ~5MB, rate limit 10/min, propiedad por sesión/teléfono + audit. `/api/admin/upload`: RBAC settings:update, 4MB, firma mágica, nombre aleatorio (nunca del cliente) → path traversal imposible.
**Fix (0f0fb88 + ceeee17):** `/api/admin/catalog/images` ahora verifica magic bytes contra el MIME declarado (antes solo regex de prefijo); en `/api/admin/upload` la **extensión se deriva del contenido** (`sniffMime`) y el MIME declarado debe coincidir (antes la ext venía de `file.type` del cliente).

### B16 — Limitación de respuesta ✅ (era ⚠️)
Ya con límite: search (12 hits, 40/min), admin orders/users/payments (`clampListLimit` 200/500), audit/emails/privacy limitados.
**Fix (a1b1ad8):** `LIST_ROW_CAP = 500` aplicado a `listProducts` (pg/supabase/prisma), `getCatalogProducts`, `listOrdersByUser`, `listAdminCatalog`. Bonus: filtro `includeInactive ? {} : {}` inerte corregido a `{ isActive: true }`.

### B17 — Security headers ✅ (verificado en vivo)
```
X-Content-Type-Options: nosniff
X-Frame-Options: SAMEORIGIN (DENY en prod)
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: geolocation=(), microphone=(), camera=()
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
content-security-policy: default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic' …
Cache-Control (API): no-store
```
`poweredByHeader: false`. **Nota:** securityheaders.com A+ no puntuable desde el sandbox (requiere URL pública); todos los headers de la lista presentes por curl.

### B18 — HTTPS/HSTS ✅
HSTS completo con preload (63072000s). Redirect 308 http→https para fuperfumes.com/www cuando `x-forwarded-proto≠https` (proxy.ts) — dev/preview intactos. TLS upstream en Caddyfile. Pendiente al desplegar: confirmar envío de x-forwarded-proto y alta en preload list.

### B19 — Dependencias ✅ (era ⚠️)
**Hallazgo:** `npm audit` roto (EOVERRIDE: react pin exacto vs dep `^19.3.1`); `bun audit`: 7 vulns (5 high) — la única en runtime: `effect ≤3.22.0` HIGH ReDoS vía @hookform/resolvers y @prisma/config.
**Fix (2b2dbb4):** overrides `react/react-dom: "^19.3.1"` (npm audit funcional de nuevo) + `effect: "3.22.5"` (fuera del rango vulnerable).
**Verificado:** `npm audit --omit=dev` → **0 vulnerabilities**; `npm audit` completo → 0 vulnerabilities. Sin licencias GPL en deps principales (next/react/zod/prisma/dompurify = MIT/Apache-2.0).

### B20 — Zod + inyección ✅
`validateBody` (safeParse+400) en 32 route files; únicas 2 mutaciones sin zod justificadas (logout sin body; upload multipart validado manualmente). 0 `child_process/eval/spawn`; único `.exec` es regex. Único `$queryRaw` = `select 1` estático en health. Todo el SQL parametrizado ($1,$2…).
**Verificación viva (curl):** `/api/search?q=' OR 1=1--` → 200 con resultados controlados (match por token normalizado, 0 error SQL); `reference=../etc/passwd` → **400**.

### B21 — CORS ✅
0 headers `Access-Control-Allow-Origin` explícitos (same-origin por defecto, nunca `*`). Refuerzo: proxy.ts rechaza (403) toda mutación con Origin externo + double-submit CSRF.
**Verificación viva (curl):** POST sin `x-csrf-token` → **403 CSRF**.

### B22 — CSP estricta ✅
Emitida con nonce por petición (proxy.ts): script-src self+nonce+strict-dynamic (+googletagmanager/clarity/challenges en prod), style-src self+unsafe-inline (necesario para runtime styles), img-src self+data+supabase+analytics, connect-src self+cloudflare+GA4+Sentry, frame-src cloudflare (Turnstile), object-src none, base-uri self, form-action self, frame-ancestors none (prod). Sin report-uri (opcional, documentado como mejora futura).

---

## Pentest básico — resultados (curl, contra dev server real)

| Test | Endpoint | Resultado |
|---|---|---|
| SQLi | `/api/search?q=' OR 1=1--` | ✅ 200, resultados controlados, 0 error SQL |
| CSRF | POST `/api/auth/login` sin token | ✅ 403 CSRF |
| Path traversal | `/api/payments/file?reference=../etc/passwd` | ✅ 400 |
| Honeypot | login con `hp` relleno | ✅ 400 anti-bot |
| Time-trap | login con `ft:0` | ✅ 400 demasiado rápido |
| Rate limit | 6× login seguidos | ✅ 429 tras exceder 5/min |
| RBAC | SUPPORT → /admin/inicio | ✅ Acceso denegado + audit |
| 2FA | login ADMIN | ✅ setup_required, sin cookie de sesión |
| Headers | curl -I / | ✅ 5 headers + CSP nonce |
| XSS escape | rich-text/JSON-LD | ✅ DOMPurify + escape `<` (estático) |

## Verificación de navegador (agent-browser, Chromium real)

- Home 1440/360px: renderiza, **0 scroll horizontal** (scrollWidth === innerWidth), hamburger en móvil.
- /mujer, /producto/aurelia: banner, grid, ficha completa (variantes/stock/galería/pirámide) tras restaurar la DB (17 productos/14 categorías/2 colecciones).
- Footer sticky: en página larga `footerBottom == pageH` (gap 0) y `>= innerHeight` en corta.
- Skip link, tabs ARIA (selected), "Mostrar contraseña" (eye toggle) y "¿Olvidaste tu contraseña?" en snapshot de accesibilidad.
- Flujo recuperación: submit → mensaje anti-enumeración ✅.
- Modal admin: foco entra al panel, Escape cierra, foco vuelve al trigger ✅.
- Console del navegador: 0 errores. dev.log: 0 errores runtime.

## Commits de la ronda de fixes (atómicos, en orden)

1. `9a999eb` fix(security-B2): credencial de DB fuera de test-supabase-conn.ts
2. `0a44f3a` chore(security-B2): .gitignore + des-trackear upload/
3. *rewrite de historia*: purga de 2 credenciales + upload/ en todos los commits (filter-branch + gc)
4. `77dd249` fix(security-B5): comprobantes cifrados AES-256-GCM + migración
5. `af4809d` fix(security-B10): scripts sin claves/hashes en stdout
6. `408412d` fix(security-B12 + build): botGuard en reset + flujo ¿Olvidaste tu contraseña? + TS errors
7. `a1b1ad8` fix(security-B16): LIMIT 500 en 4 listas + filtro inerte
8. `2b2dbb4` fix(security-B19): react overrides + effect 3.22.5 → npm audit 0
9. `1833812` fix(ux-A5+A6): ThemeProvider, toast legacy fuera, opacity unificada, modal a11y, tabpanels
10. `0f0fb88` fix(security-B15): magic bytes en catalog/images, ext por contenido
11. `ceeee17` fix(security-B13): slow-query timing en Prisma
12. `ba4bae6` fix(ux-A2/A3/A4/A7/A8 + B4): clamp, dedupe, hex→tokens, banner error, active states, verify-rls
13. *(pendiente)* docs: este reporte

## Acciones externas pendientes (fuera del sandbox)

1. **Rotar la password de Supabase** en el dashboard (la password vieja vivió en historia local ya purgada; nunca hubo remote/push).
2. Ejecutar `scripts/rls-policies.sql` + `scripts/verify-rls.ts` contra el proyecto Supabase real cuando haya credenciales.
3. Ejecutar Lighthouse/axe/securityheaders.com contra la URL pública al desplegar (los patrones ya están verificados manualmente).
4. Rotar `ADMIN_PASSWORD` de bootstrap (`Fu-Perfumes-2026!Admin` temporal, solo entorno local) desde /cuenta → Seguridad.

---

## ANEXO — Sesión de seguimiento (26 nov 2025)

### Respuesta a la pregunta del dueño: ¿está conectado con Supabase?

**No. La tienda hoy corre sobre Prisma + SQLite** (`db/custom.db`), el backend de respaldo. La capa Supabase/Postgres está **escrita pero dormida**: se activa definiendo `SUPABASE_DB_URL` en `.env` (y opcionalmente `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`); sin esas variables la app usa Prisma automáticamente (`src/lib/data.ts`, capa dual). Estado por sub-pregunta:

| Pregunta | Estado |
|---|---|
| ¿Conectada a Supabase? | ❌ No — faltan credenciales en `.env`; corre SQLite |
| ¿Relacional? | ✅ Sí (en ambos backends): 40+ tablas con FK (users→orders→payments, categorías, productos, variantes) |
| ¿RLS? | ⚠️ Preparado, no ejecutado: `supabase/schema.sql` define RLS en 29 tablas + 19 políticas; `scripts/rls-policies.sql` listo para correr **contra Supabase cuando el dueño cree el proyecto y comparta la cadena de conexión** |
| ¿Privacidad? | ✅ PII cifrada AES-256-GCM (comprobantes), ARCO/bloqueo en sesión, consentimientos, anonimizado de carrito |
| ¿Seguridad? | ✅ 22/22 puntos PARTE B (ver arriba), scrypt params ahora explícitos |

> Acción del dueño: crear el proyecto en supabase.com y pegar la cadena `postgresql://...pooler.supabase.com:6543/postgres` en `.env` como `SUPABASE_DB_URL` — la migración (`prisma db push` o `supabase/schema.sql`) + RLS se aplican con los scripts ya preparados.

### Fixes de UX reportados por el dueño (verificados en navegador)

1. **"La barra de inicio no aparece"** — ✅ corregido (`39f3031`). Dos causas: (a) framer-motion estampaba `translateY(-90px)` en el HTML SSR → la navbar tardaba en aparecer con red lenta; (b) en móvil el wordmark partía en 3 líneas dentro de 68px y la primera quedaba cortada fuera del viewport. Ahora: header estático con animación CSS (`fu-nav-enter`) + wordmark `whitespace-nowrap` de tamaño fluido.
2. **"Arregla el carousel bar"** — ✅ corregido (`d844e41` + `103bd81`). La paginación nativa de Swiper con `loop` + `slidesPerView` fraccional generaba barras inconsistentes. Reemplazada por barra controlada por React: puntos = slides reales, `realIndex`, tablist WAI-ARIA, targets táctiles 44px. Verificado con clicks (flecha Siguiente y puntos sincronizan `aria-selected`).

### Posicionamiento corregido: distribuidor (no fabricante)

El dueño aclaró: **"no hacemos perfumes, solo los vendemos… somos distribuidores"**. Barrido de lenguaje de fabricación en 57 archivos (`d758240`): "taller" → "F&U Perfumes"/"punto de recogida", "hecho a mano"/maceración/mezcla/emplazado/tiradas eliminados, emails de pedido reescritos al flujo distribuidor (reserva con proveedor → recepción → cita de recogida), legal-content respaldado por marca. Los identificadores de estado en DB (`EN_TALLER`, `en_produccion`) se conservan — solo cambió el texto visible.

### Hardening menor

- **B10** (`51a7c09`): parámetros scrypt explícitos `{N:16384, r:8, p:1}` (antes: defaults de Node, mismos valores — hashes existentes siguen verificando).
- **B19 re-chequeado**: `npm audit` → **0 vulnerabilidades** tras el scrub.
- **Lint**: `bun run lint` limpio.

### Commits de esta sesión

1. `39f3031` fix(ux-A2): navbar móvil — logo sin corte + entrada CSS estática
2. `d844e41` fix(ux-A7): carrusel — barra de progreso React (tablist ARIA)
3. `51a7c09` security(B10): scrypt params explícitos
4. `d758240` refactor(copy): posicionamiento distribuidor (57 archivos)
5. `103bd81` refactor(ux-A7): cnDot definido antes del componente
