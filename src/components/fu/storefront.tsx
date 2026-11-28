"use client";

import { ArrowUpRight } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useStore } from "@/lib/store";
import type { BannerPublic, HomeSectionId } from "@/lib/settings";
import { isOffer, type Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CategoryCards } from "./category-cards";
import { FragranceIndex } from "./fragrance-index";
import { Hero } from "./hero";
import { Marquee } from "./marquee";
import { ProductCard } from "./product-card";
import { SectionHeader } from "./section-header";
import { useBanners, useSettings } from "./settings-provider";
import { SiteShell } from "./site-shell";
import { FeaturedCarouselSkeleton } from "./skeletons";

const FeaturedCarousel = dynamic(
  () => import("./featured-carousel").then((m) => m.FeaturedCarousel),
  {
    /* AUDITORÍA A1 — fallback con la forma real del carrusel (sin hueco
     * en blanco mientras llega el chunk). */
    loading: () => <FeaturedCarouselSkeleton />,
  }
);

/**
 * Inicio dirigido por el CMS: el orden y la visibilidad de las secciones
 * viven en site_settings → homepage.sections. Cada bloque se puede
 * reordenar u ocultar desde el panel admin sin tocar código.
 */
export function Storefront({
  products,
  catalogFailed = false,
}: {
  products: Product[];
  catalogFailed?: boolean;
}) {
  const s = useSettings();
  const openProduct = useStore((state) => state.openProduct);
  const sections = s.homepage.sections.filter((x) => x.visible);

  const renderSection = (id: HomeSectionId): React.ReactNode =>
    ({
      hero: <Hero key="hero" />,
      marquee: <Marquee key="marquee" />,
      destacados: (
        <FeaturedCarousel
          products={products}
          onSelect={openProduct}
          key="destacados"
        />
      ),
      categorias: (
        <CategoryCards products={products} key="categorias" />
      ),
      banner_medio: <BannerMedioSection key="banner_medio" />,
      indice: <FragranceIndex products={products} onSelect={openProduct} key="indice" />,
      novedades: <NovedadesSection products={products} key="novedades" />,
      ofertas: <OfertasSection products={products} key="ofertas" />,
    })[id];

  return (
    <SiteShell>
      {/* AUDITORÍA A7 — si el catálogo falla, aviso visible con acción de
          recuperación (reintento via recarga; ISR revalida en ≤30 s). */}
      {catalogFailed && products.length === 0 && (
        <div
          role="alert"
          className="mx-4 mt-4 flex flex-col items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-6 py-5 text-center sm:flex-row sm:justify-between sm:text-left"
        >
          <div>
            <p className="text-[13.5px] font-semibold text-ink">
              No pudimos cargar el catálogo
            </p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Es un fallo temporal — normalmente se resuelve al recargar.
            </p>
          </div>
          <a
            href="/"
            className="focusable inline-flex h-11 shrink-0 items-center rounded-full bg-ink px-5 text-[13px] font-semibold text-pearl"
          >
            Reintentar
          </a>
        </div>
      )}
      {sections.map((sec) => renderSection(sec.id))}
    </SiteShell>
  );
}

/* ---------------------------------------------------------------------
 * Banner promocional programado (tabla banners → position medium/side)
 * Renderiza standalone para la vista previa del panel admin.
 * ------------------------------------------------------------------- */
export function BannerMedioSection() {
  const banners = useBanners();
  const medium = banners.filter((b) => b.position === "medium");
  const side = banners.filter((b) => b.position === "side");

  if (medium.length === 0 && side.length === 0) return null;

  /* Banner editorial: degradado inferior + titular (alt) + CTA visible.
   * Sin esta capa el banner es solo una imagen suelta sin contexto —
   * el usuario no sabe qué es ni qué hacer con ella. */
  const renderBanner = (b: BannerPublic, aspectClass: string) => {
    const media = (
      <span
        className={cn(
          "relative block overflow-hidden rounded-[2rem] bg-pearl-deep shadow-[0_30px_70px_-38px_rgba(42,31,38,0.45)]",
          aspectClass
        )}
      >
        <Image
          src={b.imageUrl}
          alt={b.alt || "Banner promocional F&U"}
          fill
          unoptimized
          sizes="(max-width: 768px) 92vw, 1200px"
          className="object-cover"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/35 to-transparent"
        />
        {/* Degradado lateral extra: la esquina inferior-izquierda (donde va
         * el titular) queda siempre suficientemente oscura aunque la foto
         * sea clara — el texto nunca se pierde. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink/55 via-ink/10 to-transparent"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[2rem] ring-1 ring-inset ring-ink/10"
        />
        <span className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-6 sm:p-8">
          {/* Tarjeta oscura translúcida: contraste garantizado sobre
           * cualquier imagen (foto clara u oscura). */}
          <span className="min-w-0 rounded-2xl bg-ink/55 px-5 py-3.5 ring-1 ring-inset ring-white/15 backdrop-blur-md">
            <span className="kicker block text-[9px] text-gold-soft">
              F&U · Promoción
            </span>
            <span className="mt-1.5 block font-serif text-2xl italic leading-tight text-pearl drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)] sm:text-3xl">
              {b.alt || "Edición especial F&U"}
            </span>
          </span>
          {b.linkUrl && (
            <span className="glass flex shrink-0 items-center gap-1.5 rounded-full px-5 py-2.5 text-[12px] font-semibold text-ink shadow-md">
              Ver más
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          )}
        </span>
      </span>
    );
    return b.linkUrl ? (
      <a
        key={b.id}
        href={b.linkUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="focusable group block transition-transform duration-500 hover:scale-[1.01]"
      >
        {media}
      </a>
    ) : (
      <div key={b.id} className="block">
        {media}
      </div>
    );
  };

  return (
    <section id="banner-medio" className="relative py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {medium.length > 0 && (
          <div className="fu-reveal space-y-6">
            {medium.map((b) =>
              renderBanner(b, "aspect-[16/10] w-full sm:aspect-[21/9]")
            )}
          </div>
        )}
        {side.length > 0 && (
          <div
            className={cn(
              "fu-reveal fu-reveal-d1 grid gap-4 sm:grid-cols-2",
              medium.length > 0 && "mt-6 sm:gap-6"
            )}
          >
            {side.map((b) => renderBanner(b, "aspect-video w-full"))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------
 * Novedades de temporada — piezas marcadas como nuevas (máx. 8)
 * Filas con flex-wrap + justify-center: si la última fila queda
 * incompleta, las tarjetas se centran en vez de dejar celdas vacías
 * (una tarjeta sola a la izquierda parecía un elemento roto).
 * ------------------------------------------------------------------- */
export function NovedadesSection({ products }: { products: Product[] }) {
  const items = products.filter((p) => p.isNew).slice(0, 8);
  if (items.length === 0) return null;

  return (
    <section id="novedades" className="relative py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          index="04 / 06"
          title="Novedades de temporada"
          sub="Las piezas más recientes de la selección F&U."
        />
        <ProductWrapGrid items={items} />
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------
 * Ofertas de temporada — fragancias con precio especial (máx. 8)
 * ------------------------------------------------------------------- */
export function OfertasSection({ products }: { products: Product[] }) {
  const items = products.filter((p) => isOffer(p)).slice(0, 8);
  if (items.length === 0) return null;

  return (
    <section id="ofertas" className="relative py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          index="05 / 06"
          title="Ofertas de temporada"
          sub="Fragancias seleccionadas con precio especial por tiempo limitado."
        />
        <ProductWrapGrid items={items} />
      </div>
    </section>
  );
}

/**
 * Grid adaptable de tarjetas: 2 columnas en móvil, 3 en tablet, 4 en
 * escritorio. Con flex-wrap + justify-center, la última fila incompleta
 * queda centrada y equilibrada (nunca una tarjeta perdida en una esquina).
 */
function ProductWrapGrid({ items }: { items: Product[] }) {
  return (
    <div className="fu-reveal fu-reveal-d1 mt-12 flex flex-wrap justify-center gap-4 lg:gap-6">
      {items.map((p, i) => (
        <div
          key={p.id}
          className="w-[calc(50%-8px)] md:w-[calc(33.333%-10.7px)] xl:w-[calc(25%-18px)]"
        >
          <ProductCard product={p} index={i} />
        </div>
      ))}
    </div>
  );
}

/* util compartida con las páginas de categoría */
export function offersOf(products: Product[]): Product[] {
  return products.filter((p) => isOffer(p));
}
