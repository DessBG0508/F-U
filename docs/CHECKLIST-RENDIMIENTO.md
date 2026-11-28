# CHECKLIST F&U PERFUMES — Rendimiento + Inicio + Funcionamiento

**Fecha:** 28 nov 2026 · **Verificado con:** navegador real (agent-browser) + logs del servidor (`dev.log`) + medidas de latencia. **Estado general: ✅ TODO VERIFICADO**

---

## 0 · Logo oficial F&U con color automático por categoría (28 nov, pasada 2)

| # | Punto de control | Estado | Evidencia |
|---|---|---|---|
| 0.1 | Logo procesado a máscara CSS (fondo blanco → transparente, 1455×1309) | ✅ | `public/brand/fu-logo-mask.png` + `fu-logo-white.png` (113 KB) — un solo asset para todos los colores |
| 0.2 | Componente `FuLogo` — color = fondo del elemento (`bg-current` hereda `currentColor`; acepta degradados) | ✅ | `src/components/fu/fu-logo.tsx` — `maskImage` + `aspectRatio 1455/1309` |
| 0.3 | **Color automático por categoría**: Mujer=dorado, Hombre=plateado, Unisex=oceánico, Kits=blush | ✅ | `CATEGORY_LOGO_BG` en `themes.ts` (mismos degradados del design system); verificado en screenshot: 4 tarjetas con 4 paletas |
| 0.4 | Tarjetas de colección: emblema teñido + nombres reales de perfumes + conteo de piezas | ✅ | "AURÉLIA · AMBAR ROYALE · ORO LIQUIDO +2 más" (Mujer 5), "SILVER 999 · NOIR ACIER…" (Hombre 5), "IRIS DIAMOND…" (Unisex 5), "KIT SIGNATURE…" (Kits 2) |
| 0.5 | Navbar: emblema dorado junto al wordmark (fallback si el CMS no define logo) | ✅ | desktop y móvil (390 px) en una sola fila, sin cortes |
| 0.6 | Footer: emblema dorado + kicker "Perfumes" | ✅ | sticky footer exacto (gap 0 medido en /mujer) |
| 0.7 | Favicon nuevo desde el logo (`icon.png` 512 px + `apple-icon.png` 180 px) | ✅ | `src/app/icon.png` — Next lo sirve automáticamente |
| 0.8 | `.env` restaurado tras reinicio del sandbox (Supabase Postgres + AUTH_SECRET nuevo) | ✅ | backup en `/home/z/fu-env-backup-20261128` (chmod 600); `[warmup] ok` en boot |
| 0.9 | Caché de catálogo purgada tras el cambio de backend (array vacío de la era SQLite) | ✅ | borrado `.next/dev/cache/fetch-cache` → 17 productos activos renderizados (9 destacados) |

---

## 0-bis · Letras oficiales U&F + color de navbar por sección (28 nov, pasada 3)

| # | Punto de control | Estado | Evidencia |
|---|---|---|---|
| 0.10 | Monograma oficial de las letras F&U (U&F serif, `1.1.jpeg`) a máscara CSS | ✅ | `public/brand/fu-wordmark-mask.png` (1419×1293, 44 KB) — coloreable sin regenerar |
| 0.11 | `FuWordmark` componente (misma técnica que `FuLogo`) | ✅ | `src/components/fu/fu-logo.tsx` — export + `FU_WORDMARK_ASPECT` |
| 0.12 | Navbar: emblema + monograma oficial + kicker "Perfumes" | ✅ | verificado desktop y móvil (390 px), bloque de 68 px sin cortes |
| 0.13 | **Navbar cambia de color por sección**: plata en /hombre, oceánico en /unisex, dorado por defecto | ✅ | screenshots: `/hombre` plateado, `/unisex` azul; footer SIEMPRE dorado (solo "las de arriba" cambian) |
| 0.14 | Footer + panel de /cuenta con el monograma oficial (dorados) | ✅ | `footer.tsx` + `account-view.tsx` |
| 0.15 | **FIX letras del hero diminutas** — `text-[clamp(...)]` arbitrario no existía en el CSS cacheado viejo del navegador; reemplazado por escala estándar (text-4xl→7xl) | ✅ | título renderiza 36→72 px en cualquier build, incluso con caché stale |

---

## 1 · Rendimiento de carga (rapidez)

| # | Punto de control | Estado | Evidencia |
|---|---|---|---|
| 1.1 | Warm-up del servidor al arrancar (pool TLS + cachés llenas antes del 1er visitante) | ✅ | `[warmup] settings/banners/payment-accounts/catalog ok (1.3-2.6s)` en `dev.log` al arrancar |
| 1.2 | Primera visita a `/` en caliente | ✅ | **0.18 s** (antes 1.2-2.0 s; el arranque en frío llegaba a 12 s) |
| 1.3 | Visita subsecuente a `/` | ✅ | **0.13 s** |
| 1.4 | `site_settings` ya no se consulta N veces por render (metadata + layout + página) | ✅ | deduplicación in-flight en `getOrSet` + `reactCache(getSettings)` → 1 query compartida |
| 1.5 | `payment_methods` y `banners` con caché de 1 h, invalidada al guardar en /admin | ✅ | `listActivePaymentAccounts` / `listActiveBanners` (namespace `settings`) |
| 1.6 | SELECTs de storefront por el pool de lectura (no bloquean escrituras) | ✅ | `readAllRaw`, `listPaymentMethods`, `listActiveBanners` usan `pgQueryRead` (etiqueta `read`, no `write`) |
| 1.7 | Cero errores de slow-query en consola del navegador | ✅ | 0 warnings tras recarga limpia; umbral 2 s + cooldown 5 min + warm-up |
| 1.8 | Catálogo servido de caché de Next (unstable_cache, revalidate 5 min, tags) | ✅ | claves v2 (`fu-products-all-v2`) — purga de la caché envenenada de la era SQLite |
| 1.9 | Notas olfativas presentes en el listado del catálogo (pirámide olfativa en cards/modal) | ✅ | `loadShapedProducts(..., { notes: true })` — Salida/Corazón/Fondo visibles en el modal |

## 2 · Inicio (contenido, ya no "muy vacío")

| # | Punto de control | Estado | Evidencia |
|---|---|---|---|
| 2.1 | Hero con texto, CTA y stats del CMS | ✅ | "Aromas que enamoran · Detalles que cuentan" + 17/3/~2 |
| 2.2 | Carrusel "Nueva Colección" con productos | ✅ | 9 fragancias destacadas (antes 0: `is_featured` estaba todo en `false`) |
| 2.3 | Datos: `is_featured` sincronizado desde la tabla legacy (9 productos) | ✅ | SQL `update catalog_products set is_featured = true where slug in (...)` |
| 2.4 | Datos: `old_price` migrado de la tabla legacy (precios de oferta) | ✅ | 5 variantes: oro-liquido 120, carbon-royale 135, noir-acier 180, ocean-noir 199, kit-signature 355 |
| 2.5 | **NUEVA sección "El índice de la casa"** — nombre de cada perfume + acorde + familia + precio | ✅ | 17 filas editoriales numeradas; click abre la ficha; reordenable desde /admin (sección `indice`) |
| 2.6 | Novedades de temporada (5 piezas con badge "Nuevo") | ✅ | renderiza con imágenes y precios |
| 2.7 | Ofertas de temporada (5 piezas con % descuento) | ✅ | antes no renderizaba: `comparePrice` venía `null` del catálogo normalizado |
| 2.8 | Categorías (Mujer · Hombre · Unisex · Kits) | ✅ | 4 cards — ahora con el emblema F&U teñido automáticamente + nombres de perfumes de cada colección (sección 0) |

## 3 · Flujos principales (golden path)

| # | Punto de control | Estado | Evidencia |
|---|---|---|---|
| 3.1 | Home carga sin pantalla blanca ni error boundary | ✅ | screenshot completo + 0 errores de página |
| 3.2 | Click en producto (carrusel o índice) abre ficha con variantes 30/50/100 ml | ✅ | modal AURÉLIA: $65/$95/$140 MXN, talla seleccionable |
| 3.3 | Pirámide olfativa con notas reales | ✅ | Bergamota · Mandarina · Pimienta rosa / Jazmín · Iris / Sándalo · Vainilla |
| 3.4 | Añadir al carrito | ✅ | toast "AURÉLIA · 100 ml añadido" + badge = 1 |
| 3.5 | Términos de pago correctos (50% anticipo, resto al entregar, sin envíos) | ✅ | bloque "Pleza por encargo" en la ficha |
| 3.6 | `/cuenta` carga (login/registro) | ✅ | formulario + eye-toggle de contraseña |
| 3.7 | Página de categoría `/mujer` | ✅ | hero + productos del catálogo normalizado |
| 3.8 | Persistencia del carrito entre navegaciones | ✅ | badge=1 tras navegar a /cuenta y /mujer |

## 4 · Consola, errores y respuesta del sitio

| # | Punto de control | Estado | Evidencia |
|---|---|---|---|
| 4.1 | Consola del navegador limpia (0 errores, 0 warnings) | ✅ | sesión nueva: 0 entradas |
| 4.2 | `dev.log` sin errores de slow-query ni fallos de render | ✅ | 0 entradas slow-query en el boot actual |
| 4.3 | ESLint | ✅ | `bun run lint` sin advertencias |

## 5 · Responsive y layout

| # | Punto de control | Estado | Evidencia |
|---|---|---|---|
| 5.1 | Móvil 390px: hero, nav compacta, grids a 1-2 columnas | ✅ | screenshot móvil |
| 5.2 | Footer pegado abajo y empujado naturalmente (sin flotar ni tapar) | ✅ | screenshot al final del scroll |
| 5.3 | Cookie banner funcional (aceptar/rechazar/configurar) | ✅ | aparece en sesión nueva; aceptado persiste |

---

## Problemas encontrados y corregidos en esta pasada

1. **Caché de catálogo envenenada** — la caché en disco de Next (`fu-products-all-v1`) guardó datos de la era en que `.env` estaba roto (modo SQLite: sin notas, sin ofertas, sin destacados) y **no expiraba**. Corregido: claves v2 + purga de `.next/dev/cache/fetch-cache`.
2. **Cero destacados y cero ofertas** — datos, no código: `is_featured` todo en `false` y `old_price` nunca migrado. Corregido por SQL (idempotente, reversible desde /admin).
3. **Notas vacías en el storefront** — `getCatalogProductsPg` no pedía notas ni las mapeaba. Corregido en `catalog-pg.ts`.
4. **Queries duplicadas en frío** — settings se pedía 3+ veces por render. Corregido con deduplicación in-flight (`cache.ts`) + `reactCache` (`data.ts`).
5. **Instrumentation duplicado** — había un `instrumentation.ts` en la raíz (Sentry) que ganaba al de `src/`; fusionado (Sentry + warm-up) y eliminado el duplicado.

## Pendiente fuera de alcance de esta pasada (no bloquean)

- `.env` del sandbox se regenera tras cada reinicio (backup en `.env-backup/`); en producción se gestiona con variables del proveedor.
- `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, Turnstile, GA4/Clarity: placeholders pendientes del usuario.
- Rotar la contraseña de la BD en Supabase (se expuso en chat durante la recuperación del .env).
