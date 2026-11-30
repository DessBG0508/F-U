import { CategoryView } from "@/components/fu/category-view";
import { CategorySeo } from "@/components/fu/category-seo";
import { SiteShell } from "@/components/fu/site-shell";
import { getProductsTagged } from "@/lib/cached-queries";
import { pageMetadata } from "@/lib/seo";
import { isOffer } from "@/lib/types";
import { THEMES, THEME_ORDER, type SiblingLink } from "@/lib/themes";

/* Dinámico con datos cacheados (ver detalle en src/app/page.tsx): la ISR
 * con revalidateTag dejó de revalidar en Vercel — las categorías quedaban
 * STALE-forever mostrando el catálogo congelado del build. force-dynamic
 * + unstable_cache refleja las ediciones de /admin al instante. */
export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  /* Sin "| F&U Perfumes": el template del layout añade la marca. */
  title: "Kits & Descuentos — Estuches y ofertas del mes",
  description:
    "Estuches de regalo curados por F&U y las ofertas del mes en selección limitada. Por encargo, ~2 semanas, entrega personal.",
  path: "/kits",
  images: [{ url: "/products/kit-signature.jpg", alt: "Kit Signature — estuches F&U" }],
});

export default async function KitsPage() {
  const products = await getProductsTagged();
  const theme = THEMES.KIT;
  const list = products.filter((p) => p.category === "KIT");
  const offers = products.filter((p) => isOffer(p) && p.category !== "KIT");

  const siblings: SiblingLink[] = THEME_ORDER.filter((k) => k !== "KIT").map(
    (k) => ({
      key: k,
      label: THEMES[k].label,
      href: THEMES[k].href,
      caption: THEMES[k].caption,
      dot: THEMES[k].dot,
    })
  );

  return (
    <SiteShell>
      <CategorySeo
        themeHref={theme.href}
        themeLabel={theme.label}
        products={[...list, ...offers]}
      />
      <CategoryView
        theme={theme}
        products={list}
        siblings={siblings}
        offers={offers}
      />
    </SiteShell>
  );
}
