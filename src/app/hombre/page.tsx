import { CategoryView } from "@/components/fu/category-view";
import { CategorySeo } from "@/components/fu/category-seo";
import { SiteShell } from "@/components/fu/site-shell";
import { getProductsTagged } from "@/lib/cached-queries";
import { pageMetadata } from "@/lib/seo";
import { THEMES, THEME_ORDER, type SiblingLink } from "@/lib/themes";

/* Dinámico con datos cacheados (ver detalle en src/app/page.tsx): la ISR
 * con revalidateTag dejó de revalidar en Vercel — las categorías quedaban
 * STALE-forever mostrando el catálogo congelado del build. force-dynamic
 * + unstable_cache refleja las ediciones de /admin al instante. */
export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  /* Sin "| F&U Perfumes": el template del layout añade la marca. */
  title: "Hombre — El universo de carácter",
  description:
    "Fragancias masculinas de carácter: cuero frío, acero ahumado y minerales. Eau de parfum, elixir y body mist por encargo, ~2 semanas.",
  path: "/hombre",
  images: [{ url: "/products/silver-999.jpg", alt: "SILVER 999 — perfume Hombre F&U" }],
});

export default async function HombrePage() {
  const products = await getProductsTagged();
  const theme = THEMES.HOMBRE;
  const list = products.filter((p) => p.category === "HOMBRE");

  const siblings: SiblingLink[] = THEME_ORDER.filter(
    (k) => k !== "HOMBRE"
  ).map((k) => ({
    key: k,
    label: THEMES[k].label,
    href: THEMES[k].href,
    caption: THEMES[k].caption,
    dot: THEMES[k].dot,
  }));

  return (
    <SiteShell>
      <CategorySeo themeHref={theme.href} themeLabel={theme.label} products={list} />
      <CategoryView theme={theme} products={list} siblings={siblings} />
    </SiteShell>
  );
}
