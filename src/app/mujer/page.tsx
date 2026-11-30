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
  title: "Mujer — El universo que enamora",
  description:
    "Fragancias femeninas de estela inolvidable: orientales ambaradas, florales ceremoniales en eau de parfum, elixir y body mist. Por encargo, ~2 semanas.",
  path: "/mujer",
  images: [{ url: "/products/aurelia.jpg", alt: "AURÉLIA — perfume Mujer F&U" }],
});

export default async function MujerPage() {
  const products = await getProductsTagged();
  const theme = THEMES.MUJER;
  const list = products.filter((p) => p.category === "MUJER");

  const siblings: SiblingLink[] = THEME_ORDER.filter(
    (k) => k !== "MUJER"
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
