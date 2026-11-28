import type { Metadata } from "next";
import type { CatalogProductDetail } from "@/lib/types";
import type { SiteSettings } from "@/lib/settings";

/**
 * SEO CENTRAL — Foundation para tráfico orgánico (F&U Perfumes).
 *
 * Fuente única de verdad para:
 *  · URL canónica del sitio (siteUrl) — env NEXT_PUBLIC_SITE_URL > SITE_URL
 *    > dominio de producción. /sitemap.xml y /robots.txt salen de aquí.
 *  · Canonicals + HREFLANG (alternates) para TODAS las páginas públicas.
 *  · Builders de JSON-LD (schema.org): Product, BreadcrumbList, Organization,
 *    WebSite + SearchAction, FAQPage, ItemList — consumidos por los server
 *    components vía <JsonLd/>.
 *
 * HREFLANG (es-MX + es-ES + en-US preparado):
 *  · El sitio sirve UNA versión en español para toda la audiencia hispana,
 *    así que es-MX y es-ES apuntan al mismo canonical (patrón válido —
 *    Google consolida y elimina duplicados entre regiones hispanas).
 *  · x-default → la misma URL (para búsquedas fuera de las regiones).
 *  · en-US queda PREPARADO: si mañana existe /en/…, añade "en-US" a la env
 *    SITE_LANGUAGES y apunta su href a `${base}/en${path}` — sin tocar código.
 */

/* =====================================================================
 * URL BASE
 * ===================================================================== */

export const PROD_SITE_URL = "https://fuperfumes.com";

export function siteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.SITE_URL ??
    PROD_SITE_URL
  ).replace(/\/+$/, "");
}

/** URL absoluta contra la base canónica (usa para OG images y JSON-LD). */
export function absoluteUrl(path: string, base: string = siteUrl()): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/* =====================================================================
 * CANONICAL + HREFLANG
 * ===================================================================== */

export function baseHreflangLanguages(): string[] {
  const raw = process.env.SITE_LANGUAGES ?? "es-MX,es-ES";
  return raw
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * alternates para Metadata: canonical absoluto + hreflang.
 * `path` relativo ("/producto/aurelia") — la home usa "".
 */
export function buildAlternates(
  path: string,
  base: string = siteUrl()
): Metadata["alternates"] {
  const canonical = absoluteUrl(path || "/", base);
  const languages: Record<string, string> = {};
  for (const lang of baseHreflangLanguages()) {
    // Preparado multi-idioma: un idioma con prefijo (en-US → /en/…) se
    // activa al existir la ruta; los regionales comparten el canonical.
    const prefixed = lang.toLowerCase().startsWith("en-");
    languages[lang] = prefixed
      ? absoluteUrl(`/en${path || "/"}`, base)
      : canonical;
  }
  languages["x-default"] = canonical;
  return { canonical, languages };
}

/* =====================================================================
 * HELPERS DE PRODUCTO
 * ===================================================================== */

/** Title SEO: "AURÉLIA Ambre Étoilé | F&U Perfumes" — nunca genérico. */
export function productSeoTitle(p: {
  name: string;
  subtitle: string;
}): string {
  const base = `${p.name} ${p.subtitle}`.trim().replace(/\s+/g, " ");
  return `${base} | F&U Perfumes`;
}

/** Description única ≤160 chars (recorta en palabra, sin puntos suspensivos). */
export function seoDescription(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim();
}

/* =====================================================================
 * JSON-LD BUILDERS — schema.org
 * ===================================================================== */

export type JsonLdObject = Record<string, unknown>;

const BRAND_NAME = "F&U Perfumes";

export function productJsonLd(
  detail: CatalogProductDetail,
  base: string = siteUrl()
): JsonLdObject {
  const prices = detail.variants.map((v) => v.price).filter((p) => p > 0);
  const stock = detail.variants.reduce((acc, v) => acc + v.stock, 0);
  const url = absoluteUrl(`/producto/${detail.slug}`, base);
  const images = detail.images
    .slice(0, 4)
    .map((i) => absoluteUrl(i.url, base));

  const offers: JsonLdObject = {
    "@type": "AggregateOffer",
    url,
    priceCurrency: "MXN",
    availability:
      stock > 0 ? "https://schema.org/InStock" : "https://schema.org/PreOrder",
    itemCondition: "https://schema.org/NewCondition",
    /* Encargo (made-to-order): la reserva se gestiona con el proveedor a la carta. */
    businessFunction: "https://schema.org/MadeToOrder",
  };
  if (prices.length > 0) {
    offers.lowPrice = Math.min(...prices);
    offers.highPrice = Math.max(...prices);
    offers.offerCount = detail.variants.length;
  }

  const ld: JsonLdObject = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${detail.name} ${detail.subtitle}`.trim(),
    description: seoDescription(detail.description),
    url,
    sku: detail.sku || undefined,
    image: images.length ? images : undefined,
    /* Categoría visible de la ficha: segundo elemento del breadcrumb
     * ("Inicio > Mujer > AURÉLIA…") o el primer nombre de colección. */
    category:
      detail.breadcrumbs?.find(
        (b) => b.name && !["Inicio", detail.name].includes(b.name)
      )?.name ?? detail.collections[0]?.name ?? undefined,
    brand: {
      "@type": "Brand",
      name: detail.brand || BRAND_NAME,
    },
    manufacturer: {
      "@type": "Organization",
      name: BRAND_NAME,
      url: base,
    },
    offers,
    /* Solo si hay reseñas reales en la ficha (Google penaliza ratings vacíos). */
  };
  if (detail.reviewCount > 0 && detail.rating > 0) {
    ld.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: detail.rating,
      reviewCount: detail.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }
  return ld;
}

export function breadcrumbJsonLd(
  items: { name: string; href: string | null }[],
  base: string = siteUrl()
): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((b, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: b.name,
      ...(b.href ? { item: absoluteUrl(b.href, base) } : {}),
    })),
  };
}

/** Organization en home: logo, contacto, redes (desde /admin · social+contact). */
export function organizationJsonLd(
  s: SiteSettings,
  base: string = siteUrl()
): JsonLdObject {
  const sameAs = [s.social.instagram, s.social.facebook, s.social.tiktok]
    .filter(Boolean)
    .map((u) => absoluteUrl(u, base));
  const contactPoint: JsonLdObject = {
    "@type": "ContactPoint",
    contactType: "customer service",
    email: s.contact.email,
    telephone: s.contact.phone ? `+52${s.contact.phone.replace(/\D/g, "")}` : undefined,
    availableLanguage: ["es", "en"],
  };
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: s.general.storeName || BRAND_NAME,
    url: base,
    logo: absoluteUrl(s.general.logo || "/logo.svg", base),
    description: seoDescription(s.seo.metaDescription, 300),
    email: s.contact.email,
    telephone: contactPoint.telephone,
    contactPoint,
    sameAs: sameAs.length ? sameAs : undefined,
  };
}

/** WebSite + SearchAction → sitelinks search box (necesita /busqueda?q=). */
export function websiteJsonLd(
  s: SiteSettings,
  base: string = siteUrl()
): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: s.general.storeName || BRAND_NAME,
    url: base,
    inLanguage: "es-MX",
    publisher: { "@type": "Organization", name: s.general.storeName || BRAND_NAME },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${base}/busqueda?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

/** FAQPage para /legal/preguntas-frecuentes — preguntas reales del doc. */
export function faqJsonLd(
  questions: { q: string; a: string }[]
): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

/** ItemList para páginas de categoría (Hombre, Mujer…). */
export function itemListJsonLd(
  items: { slug: string; name: string; subtitle?: string }[],
  base: string = siteUrl()
): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    numberOfItems: items.length,
    itemListElement: items.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: absoluteUrl(`/producto/${p.slug}`, base),
      name: `${p.name} ${p.subtitle ?? ""}`.trim(),
    })),
  };
}

/* =====================================================================
 * XML — sitemaps
 * ===================================================================== */

export type SitemapEntry = {
  loc: string;
  lastmod?: string;
  changefreq?: "daily" | "weekly" | "monthly" | "yearly";
  priority?: number;
};

const xmlEscape = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function sitemapXml(entries: SitemapEntry[]): string {
  const body = entries
    .map((e) => {
      const lastmod = e.lastmod
        ? `<lastmod>${e.lastmod.slice(0, 10)}</lastmod>`
        : "";
      const changefreq = e.changefreq ? `<changefreq>${e.changefreq}</changefreq>` : "";
      const priority =
        typeof e.priority === "number" ? `<priority>${e.priority.toFixed(1)}</priority>` : "";
      return `  <url><loc>${xmlEscape(absoluteUrl(e.loc))}</loc>${lastmod}${changefreq}${priority}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>`;
}

export function sitemapIndexXml(targets: string[]): string {
  const body = targets
    .map((t) => `  <sitemap><loc>${xmlEscape(absoluteUrl(t))}</loc></sitemap>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</sitemapindex>`;
}

/* =====================================================================
 * METADATA SHARED
 * ===================================================================== */

/** Metadata base común: canonical + hreflang + robots + OG/Twitter. */
export function pageMetadata(opts: {
  title: string;
  description: string;
  path?: string;
  images?: { url: string; alt?: string; width?: number; height?: number }[];
  noindex?: boolean;
  base?: string;
}): Metadata {
  const base = opts.base ?? siteUrl();
  return {
    title: opts.title,
    description: opts.description,
    alternates: buildAlternates(opts.path ?? "", base),
    ...(opts.noindex
      ? { robots: { index: false, follow: false } }
      : {}),
    openGraph: {
      title: opts.title,
      description: opts.description,
      url: absoluteUrl(opts.path ?? "/", base),
      siteName: BRAND_NAME,
      type: "website",
      locale: "es_MX",
      images: opts.images?.map((i) => ({
        url: absoluteUrl(i.url, base),
        ...(i.alt ? { alt: i.alt } : {}),
        ...(i.width ? { width: i.width } : {}),
        ...(i.height ? { height: i.height } : {}),
      })),
    },
    twitter: {
      card: "summary_large_image",
      title: opts.title,
      description: opts.description,
      images: opts.images?.map((i) => absoluteUrl(i.url, base)),
    },
  };
}
