import { JsonLd } from "@/components/fu/json-ld";
import { ProductCard } from "@/components/fu/product-card";
import { SiteShell } from "@/components/fu/site-shell";
import { getProductsTagged } from "@/lib/cached-queries";
import { SEARCH_ENGINE } from "@/lib/search-index";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import type { Product } from "@/lib/types";

/**
 * /busqueda?q=… — página de resultados SERVIDORA (target del SearchAction
 * del JSON-LD WebSite → sitelinks search box de Google).
 *
 *  · SEO: noindex por política de Google Search Central (resultados de
 *    búsqueda interna) — pero sí es CRAWLEABLE y enlazable.
 *  · Sin JS funciona: <form method="GET"> contra esta misma ruta.
 *  · Motor: SEARCH_ENGINE (typo tolerance + sinónimos + ingredientes).
 */
export const dynamic = "force-dynamic";

export const metadata = pageMetadata({
  title: "Búsqueda",
  description:
    "Busca tu fragancia por nombre, familia olfativa o ingrediente (bergamota, oud, vainilla…) en F&U Perfumes.",
  path: "/busqueda",
  noindex: true,
});

export default async function BusquedaPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim().slice(0, 80);
  const hasQuery = query.length >= 2;

  let results: Product[] = [];
  let tookMs = 0;
  let matchedIn: string[] = [];

  const all = await getProductsTagged();
  const bySlug = new Map(
    all.filter((p) => p.active).map((p) => [p.slug, p] as const)
  );

  if (hasQuery) {
    try {
      const res = await SEARCH_ENGINE.search(query, 24);
      tookMs = res.tookMs;
      results = res.hits
        .map((h) => bySlug.get(h.slug))
        .filter((p): p is Product => Boolean(p));
      matchedIn = res.hits.flatMap((h) => h.matchedIn ?? []);
    } catch (error) {
      console.error("[busqueda] motor falló:", error);
    }
  } else {
    // Sin query: sugerencias destacadas (no resultados vacíos).
    results = all.filter((p) => p.active && p.featured).slice(0, 8);
  }

  return (
    <SiteShell>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Inicio", href: "/" },
          { name: "Búsqueda", href: "/busqueda" },
        ])}
      />
      <div className="fu-grain min-h-screen bg-gradient-to-b from-pearl via-white to-pearl-deep/60 pb-24 pt-[104px]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <nav
            aria-label="Ruta de navegación"
            className="flex items-center gap-2 text-[12px] text-muted-foreground"
          >
            <a href="/" className="transition-colors hover:text-gold-deep">
              Inicio
            </a>
            <span aria-hidden>/</span>
            <span className="text-gold-deep">Búsqueda</span>
          </nav>

          <p className="kicker mt-8 text-[9px] text-gold-deep">
            Encuentra tu fragancia
          </p>
          <h1 className="mt-3 font-serif text-5xl font-semibold leading-[1.02] text-ink md:text-6xl">
            {hasQuery ? `Resultados para “${query}”` : "Buscador F&U"}
          </h1>
          <p className="mt-4 max-w-xl text-[14.5px] leading-relaxed text-muted-foreground">
            {hasQuery
              ? `${results.length} ${results.length === 1 ? "fragancia encontrada" : "fragancias encontradas"}${tookMs ? ` en ${tookMs} ms` : ""}.`
              : "Por nombre, familia olfativa o ingrediente — también entiende errores tipográficos y sinónimos (perfume = fragancia)."}
          </p>

          <form
            action="/busqueda"
            method="GET"
            role="search"
            className="mt-8 flex max-w-xl gap-2"
          >
            <label htmlFor="q" className="sr-only">
              Buscar fragancias
            </label>
            <input
              id="q"
              name="q"
              type="search"
              defaultValue={query}
              placeholder="Bergamota, oud, gourmand, AURÉLIA…"
              className="focusable h-12 flex-1 rounded-full border border-ink/12 bg-white/85 px-5 text-[14px] text-ink outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-gold"
            />
            <button
              type="submit"
              className="focusable h-12 rounded-full bg-gold-gradient px-6 text-[13px] font-semibold text-ink shadow-[0_10px_24px_-10px_rgba(184,153,104,0.8)] transition-transform duration-300 hover:scale-[1.02]"
            >
              Buscar
            </button>
          </form>

          <div className="hairline my-10" />

          {hasQuery && results.length === 0 ? (
            <p className="text-[14px] text-muted-foreground">
              Sin coincidencias para “{query}”. Prueba con un ingrediente
              (bergamota, ámbar) o explora las{" "}
              <a href="/novedades" className="text-gold-deep underline underline-offset-4">
                novedades de la selección
              </a>
              .
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {results.map((p, i) => (
                <ProductCard key={p.id} product={p} index={i} />
              ))}
            </div>
          )}

          {/* Debug de motor visible solo en desarrollo */}
          {process.env.NODE_ENV !== "production" && matchedIn.length > 0 && (
            <p className="mt-6 font-mono text-[11px] text-muted-foreground">
              matched-in: {matchedIn.slice(0, 8).join(", ")}
            </p>
          )}
        </div>
      </div>
    </SiteShell>
  );
}
