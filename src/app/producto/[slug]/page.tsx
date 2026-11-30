import { notFound } from "next/navigation";
import { ProductDetailView } from "@/components/fu/product-detail";
import { JsonLd } from "@/components/fu/json-ld";
import { SiteShell } from "@/components/fu/site-shell";
import { getProductBySlugTagged } from "@/lib/cached-queries";
import {
  breadcrumbJsonLd,
  buildAlternates,
  productJsonLd,
  productSeoTitle,
  seoDescription,
  siteUrl,
} from "@/lib/seo";

/* Dinámico con datos cacheados (ver detalle en src/app/page.tsx): la ISR
 * con revalidateTag dejó de revalidar en Vercel y las fichas sin
 * generateStaticParams ya renderizaban por petición (no-store). Con
 * force-dynamic el render explícito lee unstable_cache (TTL 5 min +
 * invalidación por tag al mutar) — la ficha siempre refleja la DB. */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

/**
 * METADATA POR PRODUCTO — nada de títulos genéricos:
 *   "AURÉLIA Ambre Étoilé | F&U Perfumes" (template del layout añade la marca)
 *   · Description única ≤160 chars recortada en palabra.
 *   · Canonical absoluto + hreflang es-MX/es-ES/x-default.
 *   · OG image 1200×630 dinámica: la genera el archivo opengraph-image.tsx
 *     de este segmento (Next la inyecta en og:image y twitter:image).
 */
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const product = await getProductBySlugTagged(slug);
  if (!product) {
    return {
      title: "Producto no encontrado",
      robots: { index: false, follow: false },
    };
  }

  const title = productSeoTitle(product);
  const description = seoDescription(product.description);

  return {
    title: `${product.name} ${product.subtitle}`.trim(),
    description,
    alternates: buildAlternates(`/producto/${product.slug}`, siteUrl()),
    openGraph: {
      title,
      description: product.subtitle,
      type: "website",
      url: `${siteUrl()}/producto/${product.slug}`,
      siteName: "F&U Perfumes",
      locale: "es_MX",
    },
    twitter: { card: "summary_large_image" as const },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const detail = await getProductBySlugTagged(slug);
  if (!detail) notFound();

  return (
    <SiteShell>
      {/* JSON-LD: Product (offers + aggregateRating + brand) y BreadcrumbList
          — Rich Results de Google sobre la ficha real de la DB. */}
      <JsonLd data={productJsonLd(detail)} />
      <JsonLd data={breadcrumbJsonLd(detail.breadcrumbs)} />
      <ProductDetailView detail={detail} />
    </SiteShell>
  );
}
