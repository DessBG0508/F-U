"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import type { Swiper as SwiperClass } from "swiper";
import {
  Autoplay,
  EffectCoverflow,
  Navigation,
} from "swiper/modules";
import { Swiper, SwiperSlide } from "swiper/react";
import "swiper/css";
import "swiper/css/effect-coverflow";
import "swiper/css/navigation";
import { formatMXN, isOffer, type Product } from "@/lib/types";
import { FAMILY_LABEL, TYPE_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useSettings } from "./settings-provider";
import { SectionHeader } from "./section-header";

/**
 * Coverflow carrusel F&U — inspirado en Skiper47 (Swiper coverflow)
 * con overlay editorial, navegación glass y autoplay suave.
 * Muestra los productos marcados como "Destacado" en el panel admin;
 * si no hay ninguno, usa los primeros 8 activos como respaldo.
 */
/* Punto de la barra de progreso: pildora dorada si activo, gris si no. */
function cnDot(isActive: boolean): string {
  return cn(
    "block rounded-full transition-all duration-300",
    isActive
      ? "h-2 w-7 bg-gold-gradient"
      : "h-2 w-2 bg-ink/20 group-hover/tap:bg-gold/60"
  );
}

export function FeaturedCarousel({
  products,
  onSelect,
}: {
  products: Product[];
  onSelect: (p: Product) => void;
}) {
  const s = useSettings();
  const featured = products.filter((p) => p.featured);
  const slides =
    featured.length > 0
      ? featured
      : products.slice(0, 8);

  /* FIX UX "carousel bar" — paginación controlada por React en vez de los
   * bullets nativos de Swiper: con loop + slidesPerView fraccional el
   * contador nativo desincronizaba (puntos de más, pildora activa fuera
   * de secuencia). Con `realIndex` la barra siempre refleja el slide
   * REAL (1..N) y el HTML SSR llega sin sorpresas. */
  const [active, setActive] = useState(0);
  const [swiperInstance, setSwiperInstance] = useState<SwiperClass | null>(null);
  const onSlideChange = (sw: SwiperClass) => setActive(sw.realIndex);
  const swiperGoto = (i: number) => swiperInstance?.slideToLoop(i);

  return (
    <section id="destacados" className="relative overflow-hidden py-16 lg:py-24">
      <div
        aria-hidden
        className="absolute left-1/2 top-1/2 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold-soft/30 blur-[140px]"
      />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          index="01 / 06"
          title={s.featured.title}
          sub={s.featured.sub}
        />

        <div className="fu-reveal relative mt-12">
          <Swiper
            /* AUDITORÍA A6 — región de carrusel declarada (WAI-ARIA):
             * roledescription + etiqueta; las flechas ya tienen aria-label. */
            role="region"
            aria-roledescription="carrusel"
            aria-label="Fragancias destacadas"
            spaceBetween={24}
            effect="coverflow"
            grabCursor
            centeredSlides
            loop
            slidesPerView={1.2}
            breakpoints={{
              640: { slidesPerView: 1.7, spaceBetween: 28 },
              1024: { slidesPerView: 2.5, spaceBetween: 40 },
            }}
            coverflowEffect={{
              rotate: 0,
              slideShadows: false,
              stretch: 0,
              depth: 130,
              modifier: 2.4,
            }}
            autoplay={{ delay: 4600, disableOnInteraction: false }}
            onSlideChange={onSlideChange}
            onSwiper={(sw) => {
              setSwiperInstance(sw);
              setActive(sw.realIndex);
            }}
            navigation={{
              nextEl: ".fu-carousel-next",
              prevEl: ".fu-carousel-prev",
            }}
            modules={[EffectCoverflow, Autoplay, Navigation]}
            className="fu-carousel !pb-8"
          >
            {slides.map((p, index) => {
              const off = isOffer(p);
              return (
                <SwiperSlide key={p.id}>
                  <button
                    onClick={() => onSelect(p)}
                    aria-label={`Ver ${p.name}`}
                    className="fu-slide-shadow group relative block h-[340px] w-full overflow-hidden rounded-[1.75rem] border border-black/5 bg-gradient-to-b from-white via-white to-pearl-deep text-left transition-transform duration-500 hover:scale-[1.01] sm:h-[400px] lg:h-[440px]"
                  >
                    <Image
                      src={p.image}
                      alt={`${p.name} — ${p.subtitle}`}
                      fill
                      /* La 1ª imagen del carrusel puede ser el LCP → eager
                       * (warning de dev); el resto carga lazy por defecto. */
                      loading={index === 0 ? "eager" : "lazy"}
                      sizes="(max-width: 640px) 90vw, (max-width: 1024px) 50vw, 560px"
                      className="object-contain p-8 mix-blend-multiply transition-transform duration-700 ease-out group-hover:scale-[1.06]"
                    />
                    {/* Overlay */}
                    <div
                      aria-hidden
                      className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-ink/85 via-ink/35 to-transparent"
                    />
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5">
                      <div>
                        <p className="kicker text-[9px] text-gold-soft/90">
                          {FAMILY_LABEL[p.family] ?? p.family} ·{" "}
                          {TYPE_LABEL[p.type] ?? p.type}
                        </p>
                        <p className="mt-1.5 font-serif text-2xl italic leading-tight text-pearl">
                          {p.name}
                        </p>
                        <p className="mt-0.5 text-[12px] text-pearl/70">
                          {p.subtitle}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        {off && p.comparePrice && (
                          <p className="text-[11px] text-pearl/50 line-through">
                            {formatMXN(p.comparePrice)}
                          </p>
                        )}
                        <p className="font-serif text-xl font-semibold text-gold-soft">
                          {formatMXN(p.price)}
                        </p>
                      </div>
                    </div>
                    {/* Shine sweep */}
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-1000 group-hover:translate-x-full"
                    />
                    {/* Badges apilados — Nuevo y Oferta nunca se solapan */}
                    <div className="absolute left-4 top-4 flex flex-col items-start gap-1.5">
                      {p.isNew && (
                        <span className="rounded-full bg-gold-gradient px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink">
                          Nuevo
                        </span>
                      )}
                      {off && (
                        <span className="rounded-full bg-ink px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-soft">
                          Oferta
                        </span>
                      )}
                    </div>
                  </button>
                </SwiperSlide>
              );
            })}
          </Swiper>

          {/* Barra de progreso — controlada por React (WAI-ARIA tablist).
           * Punto = slide real; la pildora dorada marca el activo. Objetos
           * táctiles de 44px vía padding transparente. */}
          <div
            className="mt-2 flex justify-center"
            role="tablist"
            aria-label="Progreso del carrusel"
          >
            {slides.map((p, i) => (
              <button
                key={p.id}
                role="tab"
                aria-label={`Ir a ${p.name} (slide ${i + 1} de ${slides.length})`}
                aria-selected={i === active}
                onClick={() => swiperGoto(i)}
                className="focusable group/tap flex h-9 cursor-pointer items-center px-1"
              >
                <span
                  className={cnDot(i === active)}
                />
              </button>
            ))}
          </div>

          {/* Navigation */}
          <button
            aria-label="Anterior"
            className="fu-carousel-prev focusable glass absolute left-2 top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full text-ink shadow-lg transition-all duration-300 hover:scale-110 active:scale-95 hover:text-gold-deep sm:flex lg:left-6"
          >
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <button
            aria-label="Siguiente"
            className="fu-carousel-next focusable glass absolute right-2 top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full text-ink shadow-lg transition-all duration-300 hover:scale-110 active:scale-95 hover:text-gold-deep sm:flex lg:right-6"
          >
            <ChevronRightIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
    </section>
  );
}
