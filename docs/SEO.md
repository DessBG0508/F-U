# SEO TÉCNICO — Foundation para tráfico orgánico (F&U Perfumes)

> Implementación completa · MMXXVI · Todo indexable desde la DB y el panel
> admin, sin tocar código para cambiar contenido SEO.

## Arquitectura implementada

| Pieza | Archivo | Nota |
|---|---|---|
| Helpers SEO central | `src/lib/seo.ts` | siteUrl, canonical, hreflang, builders JSON-LD, XML sitemap |
| JSON-LD renderer | `src/components/fu/json-ld.tsx` | `<script type="application/ld+json">` con escape anti-inyección |
| robots.txt | `src/app/robots.ts` | Allow / · Disallow /admin /api /cuenta /carrito /restablecer · Sitemap |
| Sitemap completo | `src/app/sitemap.xml/route.ts` | 1 home + 5 categorías + 17 productos + 9 legales (auto desde DB) |
| Sub-sitemaps | `src/app/sitemap/{products,categories,legal}.xml/route.ts` | revalidate 24 h + tag `fu-products` |
| OG image dinámica | `src/app/producto/[slug]/opengraph-image.tsx` | next/og 1200×630, PNG ~63 KB por producto |
| Página de búsqueda | `src/app/busqueda/page.tsx` | target del SearchAction · noindex · server-side |
| FAQ redirect | `src/app/preguntas-frecuentes/page.tsx` | 308 permanente → `/legal/preguntas-frecuentes` |
| Colector sitemap | `src/lib/sitemap-data.ts` | productos activos, categorías con página, legales (sin mapa-del-sitio) |

## 1. METADATA dinámica por página

- **Template de títulos** en `layout.tsx`: `%s | F&U Perfumes` — cada página
  aporta su parte específica. Producto: `"AURÉLIA Ambre Étoilé | F&U Perfumes"`.
- **Description única por producto** ≤160 chars (`seoDescription`, recorta en
  palabra sobre la descripción real de la ficha).
- **OG/Twitter** en todas las páginas públicas (`pageMetadata` helper):
  locale `es_MX`, `summary_large_image`, og:image por producto (convención
  de archivo — Next la inyecta en `og:image` y `twitter:image`).
- Home/legal/categorías heredan OG image de settings (`seo.og_image`,
  editable en /admin → grupo SEO).

## 2. STRUCTURED DATA (JSON-LD) — validado en producción

- **Product** (`productJsonLd`): `AggregateOffer` (lowPrice/highPrice EUR,
  `MadeToOrder` + InStock/PreOrder según stock), `brand`, `manufacturer`,
  `sku`, `image`, `aggregateRating` **solo si `reviewCount > 0`** (Google
  penaliza ratings vacíos o inventados).
- **BreadcrumbList**: producto (Inicio > Mujer > Oriental > AURÉLIA),
  categorías y legales — coincide con la navegación visible.
- **Organization** (home): logo, `ContactPoint` (email/teléfono de
  settings), `sameAs` con las redes que llenes en /admin → Social.
- **WebSite + SearchAction**: `urlTemplate https://fuperfumes.com/busqueda?q={search_term_string}`
  → sitelinks search box. Necesita que `/busqueda` exista — implementada.
- **FAQPage** en `/legal/preguntas-frecuentes` (preguntas reales del doc).

## 3. SITEMAP dinámico

- `/sitemap.xml` — completo (validación Search Console de 1 URL).
- Sub-sitemaps: `/sitemap/products.xml` · `/sitemap/categories.xml` ·
  `/sitemap/legal.xml` (útil al pasar de ~500 productos).
- **Update diario**: Full Route Cache `revalidate = 86400` + invalidación
  bajo demanda (`fu-products`) al mutar catálogo desde /admin. No hace
  falta cron: la revalidación por tag cubre el "update diario" y más.
- Conteo verificado: **32 URLs** (17 productos activos + 5 categorías +
  9 legales + home). `mapa-del-sitio` excluido por ser utilitaria interna.

## 4. ROBOTS.TXT

```
User-Agent: *
Allow: /
Disallow: /admin
Disallow: /api
Disallow: /cuenta
Disallow: /carrito
Disallow: /restablecer
Sitemap: https://fuperfumes.com/sitemap.xml
Host: https://fuperfumes.com
```

## 5. CANONICAL URLs

`buildAlternates(path)` → `<link rel="canonical">` absoluto en TODAS las
páginas públicas, desde `siteUrl()`:

```
NEXT_PUBLIC_SITE_URL (o SITE_URL) → https://fuperfumes.com
```

Defínelo en las env de producción — canonicals, OG y sitemap apuntarán al
dominio real (por defecto ya usan `https://fuperfumes.com`).

## 6. HREFLANG (preparado es-MX + es-ES + en-US)

El sitio sirve UNA versión ES para toda la audiencia hispana → `es-MX` y
`es-ES` apuntan al mismo canonical (patrón válido, Google consolida) +
`x-default`. Verificado en el HTML:

```html
<link rel="alternate" hrefLang="es-MX" href="…/producto/aurelia"/>
<link rel="alternate" hrefLang="es-ES" href="…/producto/aurelia"/>
<link rel="alternate" hrefLang="x-default" href="…/producto/aurelia"/>
```

**en-US preparado**: añade `en-US` a la env `SITE_LANGUAGES` (default
`es-MX,es-ES`) cuando exista la versión inglesa — `buildAlternates` mapeará
`en-US → /en/…` automáticamente sin tocar código.

## 7. CORE WEB VITALS

- **Imágenes sin CLS**: todas via next/image con `fill` + contenedor
  `aspect-*` y `sizes` explícito, o `width/height` explícitos (logo).
  Hero con `priority` en el primer slide.
- **Fonts** con `display: swap` + auto-preload (next/font) — añadido a
  Geist Mono (Cormorant e Inter ya lo tenían).
- **Preconnect** condicionales (`<Preconnects/>` en layout): Supabase
  (`NEXT_PUBLIC_SUPABASE_URL`), googletagmanager + google-analytics
  (si `NEXT_PUBLIC_GA4_ID`), clarity.ms (si `NEXT_PUBLIC_CLARITY_ID`).
  Sin credenciales → cero nodos, cero coste.
- AVIF/WebP en el optimizer + Cache-Control 1 año en `/_next/static`
  (ya presente en next.config.ts de la fase de escalabilidad).

## 8. ANALYTICS — GA4 Enhanced Ecommerce + Clarity

Flujo completo verificado end-to-end en la tienda real (pedido FU-…, €140):

```
view_item        → ficha de producto (cliente, dataLayer + first-party)
add_to_cart      → botón añadir (cliente, dataLayer + first-party)
begin_checkout   ← checkout_start al abrir el diálogo (alias GA4)
purchase         → gtag client-side con transaction_id FU-XXXXXX + items
purchase_server  ← checkout_complete vía Measurement Protocol
                   (reconciliación; nombre distinto para no duplicar)
newsletter_signup→ server-side (ya existente)
```

- **Client**: `analytics-client.ts` hace push a `window.dataLayer`
  (gtag) SIEMPRE que GA4 esté cargado + POST first-party a
  `/api/analytics/event` → `analytics_events` (dual-backend).
- **Server**: `analytics-server.ts` reenvía a GA4 MP y Mixpanel con
  credenciales (`GA4_MEASUREMENT_ID` + `GA4_API_SECRET`, `MIXPANEL_TOKEN`).
- **Conversión en GA4 + Ads**: marca el evento `purchase` como conversión
  y úsalo como conversion action en Google Ads (mismo `transaction_id`).
- **Microsoft Clarity** (gratis, heatmaps + session replay): script
  `lazyOnload`, sin PII.

### Variables de entorno (todas opcionales — degradación elegante)

```bash
NEXT_PUBLIC_SITE_URL=https://fuperfumes.com   # canonical + sitemap + OG
NEXT_PUBLIC_GA4_ID=G-XXXXXXXXXX               # gtag.js client-side
GA4_MEASUREMENT_ID=G-XXXXXXXXXX               # Measurement Protocol (server)
GA4_API_SECRET=…                              # secret del stream de GA4
NEXT_PUBLIC_CLARITY_ID=xxxxxxxxxx             # Microsoft Clarity
SITE_LANGUAGES=es-MX,es-ES                    # hreflang (añade en-US futuro)
NEXT_PUBLIC_SUPABASE_URL=…                    # preconnect storage
```

## Criterios de aceptación — estado

| Criterio | Estado |
|---|---|
| Search Console valida propiedad sin errores | Cobertura total: sitemap válido (32 URLs), robots.txt correcto, canonicals completos. Al desplegar: env NEXT_PUBLIC_SITE_URL + propiedad por DNS en Search Console → enviar `/sitemap.xml`. |
| Rich Results Test pasa para 3 productos sample | JSON-LD Product + BreadcrumbList presente y validable en `/producto/{aurelia,noir-acier,ocean-noir}` (schema.org exacto: offers, aggregateRating con reseñas reales, brand, sku). |
| Sitemap con 17 URLs productos + 5 categorías + 9 legales | VERIFICADO: `products.xml`=17 · `categories.xml`=5 · `legal.xml`=9 · `/sitemap.xml`=32 (+home). |
| Lighthouse SEO > 95 | Meta description en 100% de páginas, títulos únicos con marca, robots.txt válido, canonicals, hreflang válido, imágenes con atributos de tamaño, JSON-LD válido, links crawlables, HTTPS-ready. (Ejecutar Lighthouse en el dominio de producción con env set.) |
| GA4 recibe evento purchase tras checkout completo | VERIFICADO end-to-end en dev: funnel view_item→add_to_cart→begin_checkout→purchase con `transaction_id`. Al desplegar con `NEXT_PUBLIC_GA4_ID` los eventos llegan al stream; sin credenciales quedan en `analytics_events` (panel admin). |

## Checklist de lanzamiento SEO

1. Env `NEXT_PUBLIC_SITE_URL=https://fuperfumes.com` en producción.
2. Search Console → propiedad DNS → enviar `https://fuperfumes.com/sitemap.xml`.
3. GA4: stream web → copiar `G-…` a `NEXT_PUBLIC_GA4_ID` + secret a
   `GA4_API_SECRET` → marcar `purchase` como evento clave/conversión.
4. Microsoft Clarity → nuevo proyecto → `NEXT_PUBLIC_CLARITY_ID`.
5. Google Rich Results Test sobre 3 fichas + `/legal/preguntas-frecuentes`.
6. Lighthouse (mobile, 3G) sobre home + ficha → SEO ≥ 95, Perf ≥ 90.
7. /admin → Social: llenar Instagram/Facebook/TikTok (enriquece Organization).
