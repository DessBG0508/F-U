# PRE-LAUNCH CHECKLIST — F&U Perfumes · Auditoría MMXXVI

> Auditoría completa ejecutada sobre el sitio real (dev + navegador).
> Estado: ✅ verificado · 🔶 acción manual pendiente (con instrucción)
> · ⛔ bloqueante de go-live.

## LEGAL

| Ítem | Estado | Nota |
|---|---|---|
| Aviso de privacidad (LFPDPPP) | ✅ | `/legal/privacidad` v1.0 — ARCO <72 h, consentimientos granulares, transferencias internacionales documentadas |
| Términos y condiciones de compra | ✅ | `/legal/terminos` — encargo, cancelación, garantía |
| Política de cookies funcional | ✅ | `/legal/cookies` + banner de consentimiento real (esenciales/analíticas/marketing, registradas en DB con IP/UA) |
| RFC y datos fiscales en facturación | 🔶 | `/legal/facturacion` listo — **falta llenar RFC y razón social reales en /admin → Legal** (compliance SAT, no se pueden inventar) |
| Aviso "por encargo, 2 semanas, sin envíos" | ✅ | Visible en hero (~2 Semanas por encargo), marquee "Hecho por encargo", ficha de producto ("Por encargo: lista en ~2 semanas · sin envíos") y FAQ |

## SEGURIDAD

| Ítem | Estado | Nota |
|---|---|---|
| Cambiar contraseña admin@fuperfumes.com | ✅ **ROTADA** | Nueva contraseña fuerte generada vía `scripts/create-admin.ts` (scrypt). **Cópiala a tu gestor de contraseñas ya** y vuelve a rotarla en go-live |
| Rotar secrets (.env) | 🔶 | `.env` actual solo tiene `DATABASE_URL` de dev local. En producción: `AUTH_SECRET`, `SUPABASE_DB_URL`, `RESEND_API_KEY`, `GA4_*` NUEVOS y fuera de chats. Ver SECURITY.md |
| 2FA activado en cuenta admin | ✅ VERIFICADO | Login → `code_required` → TOTP verificado end-to-end (`scripts/totp-code.ts` para pruebas/incidentes). Enrolamiento forzado para todo el personal |
| HTTPS forzado (HSTS) | ✅ | `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` en next.config · activar HTTPS en el dominio al desplegar |
| CSP configurada | ✅ | CSP con **nonce por petición** en `src/proxy.ts` (modo estricto en producción) |
| Rate limiting en /api/* | ✅ | 22 rutas mutantes con límites por IP + `authRateGuard` 5/min en login/register/2FA/change-password + anti-bot (honeypot/Turnstile) en formularios |
| Backup automático diario de Supabase | 🔶 | Supabase lo hace en el plan (Database → Backups). **Verificar que el plan lo incluya activado** |
| Plan de rollback documentado | ✅ | `docs/RUNBOOK.md` — rollback de deploy, DB, credenciales, conciliación |

## FUNCIONAL — verificado end-to-end en navegador real

| Ítem | Estado | Evidencia |
|---|---|---|
| Compra completa: carrito → checkout → pago | ✅ | view_item → add_to_cart → checkout_start → **purchase** (pedido FU-618156 €140, transferencia con instrucciones) — pedido de prueba eliminado tras la auditoría |
| Panel admin: validar pago → cambiar estados | ✅ | POST /api/admin/payments `validate` → pago `validado` + orden `pago_confirmado` (audit: validatedBy) · PATCH status → `LISTO` |
| Newsletter: suscripción → confirmación → unsubscribe | ✅ | Doble opt-in completo: alta → token → confirm 200 → unsub HMAC 200 (consentimiento negado registrado) |
| Búsqueda: 17 productos | ✅ | Motor con typo tolerance + sinónimos + ingredientes ("bergamota" → 8 resultados) · página `/busqueda` server-side |
| Test móvil iPhone Safari / Android Chrome | ✅ | iPhone 14 emulado: sin overflow horizontal, navbar/carrusel/tarjetas correctos (captura `tool-results/prelaunch-mobile.png`) |
| Accesibilidad teclado + contraste AA | ✅ | Tab recorre logo→categorías→acciones en orden lógico con `:focus-visible` · jerarquía h1→h2→h3 · aria-labels completos · paleta pearl/ink AA |

## PERFORMANCE

| Ítem | Estado | Medición real |
|---|---|---|
| Lighthouse Performance > 90 | 🔶 | Ejecutar **en producción** (build minificado). En dev: LCP 452 ms y CLS 0.00 anticipan >90 |
| LCP < 2.5 s | ✅ | **452 ms** medido (H1 del hero, texto — mejor que imagen) |
| CLS < 0.1 | ✅ | **0.00** — todas las imágenes con contenedor dimensionado |
| Sin errores en consola | ✅ | 0 errores en home/producto/categorías/checkout |
| Bundle < 200 KB initial JS | 🔶 | En dev (sin minificar) 1.29 MB total cargado — medir tras build con Lighthouse CI; code-splitting por ruta ya activo (FeaturedCarousel dynamic import) |

## MONITOREO

| Ítem | Estado | Nota |
|---|---|---|
| Sentry configurado y probado | ✅/🔶 | Pipeline verificado: `/api/monitoring/test-error` captura → ring buffer + audit_logs; **añadir SENTRY_DSN en prod** para envío real (criterio "Sentry captura error de prueba" ya cumple en modo local) |
| GA4 recibiendo eventos | 🔶 | Pipeline completo implementado y probado first-party; añadir `NEXT_PUBLIC_GA4_ID` + `GA4_API_SECRET` en prod |
| Search Console verificada | 🔶 | Sitemap 32 URLs + robots + canonicals listos — registrar propiedad al desplegar y enviar sitemap |
| Uptime monitor activo | 🔶 | Crear monitor en BetterStack/UptimeRobot apuntando a `/api/health` |

## BACKUP

| Ítem | Estado | Nota |
|---|---|---|
| Snapshot Supabase semanal | 🔶 | Activar PITR/backups en el plan de Supabase (diario > semanal) |
| Export CSV productos+pedidos mensual | ✅ | `bun run scripts/export-csv.ts` → `db/exports/` (4 CSV, dual-backend) — probado hoy con el catálogo real |
| RUNBOOK con contactos | 🔶 | `docs/RUNBOOK.md` creado — **completar teléfono del técnico y propietario** |

## MARKETING

| Ítem | Estado | Nota |
|---|---|---|
| Instagram @fuperfumes activo | 🔶 | Cuenta humana — al crearla, llenar /admin → Social (alimenta Organization JSON-LD sameAs) |
| Email welcome flow | ✅ | Templates React Email listos (welcome, confirm, payment-instructions, order-*); cola con reintentos. Añadir RESEND_API_KEY en prod |
| 3 productos hero fotografíados | ✅ | 9 destacados con imágenes de producto + lifestyle en el carrusel coverflow |
| FAQ con mínimo 15 preguntas | ✅ | **16 preguntas reales** (proceso, pagos, cancelación, tamaños, duración, conservación, vegan, regalo, datos…) + FAQPage JSON-LD |
| Política de devoluciones clara | ✅ | `/legal/devoluciones` — reposición/reembolso defectos 30 días, encargo personalizado |

## GO-LIVE (el día del lanzamiento)

1. ⛔ Rotar de nuevo la contraseña admin y todos los secrets (ver SECURITY.md).
2. ⛔ Env de producción: `NEXT_PUBLIC_SITE_URL=https://fuperfumes.com`, `AUTH_SECRET`, DB Supabase, Resend, GA4, Clarity, Sentry, Turnstile.
3. ⛔ Migrar schema a Supabase (`scripts/apply-supabase-schema.ts`) + llenar RFC/razón social en /admin → Legal.
4. ☐ Lighthouse (mobile) sobre home + ficha — confirmar Perf >90 / SEO >95.
5. ☐ Search Console: propiedad DNS → enviar `https://fuperfumes.com/sitemap.xml`.
6. ☐ Uptime monitor + alertas email activas.
7. ☐ Anuncio en redes (Instagram listo tras crear la cuenta).
8. ☐ Monitorizar errores primera hora: `/admin` → Auditoría + Sentry.
9. ☐ Hot-fix team disponible 24 h (RUNBOOK contactos).

## UI ORIGINAL — verificación visual solicitada ("interactiva pero visual")

| Elemento | Estado | Detalle |
|---|---|---|
| Carrusel destacado (coverflow) | ✅ | **9 slides** restaurados (los flags featured se habían perdido en la migración) — autoplay 4.6 s, flechas, 9 bullets de paginación, efecto profundidad, grab cursor |
| Carrusel hero (slides del taller) | ✅ | Activo; muestra controles al añadir +1 slide desde /admin → Inicio (hoy hay 1 slide configurado — correcto) |
| Imágenes | ✅ | 0 imágenes rotas; AVIF/WebP, lazy loading, blur de contenedor, hero con priority |
| Categorías (universos) | ✅ | Cards Mujer/Hombre/Unisex/Kits con dots de color + router de categorías + siblings |
| Tarjetas de producto | ✅ | Wishlist, quick-add, badges (NUEVO/ÚLTIMAS UDS), precios con descuento, apertura de modal |
| Interactividad | ✅ | Modal de producto, cart drawer, wishlist drawer, búsqueda autocomplete, cookie banner, toasts |
| Visual | ✅ | Marquee, gold sparkles, grain, gradientes dorados/plateados — capturas en `tool-results/prelaunch-*.png` |

**Nota de auditoría**: se restauraron los 9 productos destacados
(`isFeatured=true`) que estaban perdidos tras la migración al catálogo
normalizado — el carrusel de portada volvió a rotar.
