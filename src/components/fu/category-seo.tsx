import { JsonLd } from "@/components/fu/json-ld";
import { breadcrumbJsonLd, itemListJsonLd } from "@/lib/seo";
import type { Product } from "@/lib/types";

/**
 * SEO DE CATEGORÍA — JSON-LD compartido por las 5 rutas públicas
 * (/mujer · /hombre · /unisex · /kits · /novedades):
 *
 *  · BreadcrumbList: Inicio > {Categoría}
 *  · ItemList: los productos indexables de la página (Rich Results)
 *
 * Server component — no hidrata, cero JS en el cliente.
 */
export function CategorySeo({
  themeHref,
  themeLabel,
  products,
}: {
  themeHref: string;
  themeLabel: string;
  products: Product[];
}) {
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", href: "/" },
          { name: themeLabel, href: themeHref },
        ])}
      />
      <JsonLd
        data={itemListJsonLd(
          products
            .filter((p) => p.active)
            .slice(0, 100)
            .map((p) => ({
              slug: p.slug,
              name: p.name,
              subtitle: p.subtitle,
            }))
        )}
      />
    </>
  );
}
