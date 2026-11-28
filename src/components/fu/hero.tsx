"use client";

import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Sparkles,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { HeroSlide } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { GoldSparkles } from "./gold-sparkles";
import { useBanners, useSettings } from "./settings-provider";

const EASE = [0.22, 1, 0.36, 1] as const;
const AUTO_ADVANCE_MS = 7000;

/* prefers-reduced-motion como store externo (lint-friendly, SSR-safe) */
const subscribeReducedMotion = (onStoreChange: () => void) => {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
};

/**
 * Portada — carrusel de slides alimentado por el CMS:
 * banners programados (tabla banners, position "hero") + slides editables
 * (site_settings → hero.slides). Mantiene el ADN visual: tilt 3D con el
 * ratón, chips de vidrio flotantes, marca de agua gigante, brillos.
 */
export function Hero() {
  const s = useSettings();
  const banners = useBanners();

  const slides = useMemo<HeroSlide[]>(() => {
    const fromBanners = banners
      .filter((b) => b.position === "hero")
      .map<HeroSlide>((b) => ({
        id: `banner-${b.id}`,
        badge: "Edición especial",
        titleTop: "",
        titleHighlight: "",
        titleBottom: "",
        description: "",
        ctaLabel: b.linkUrl ? "Ver más" : "",
        ctaHref: b.linkUrl || "#",
        image: b.imageUrl,
        stats: [],
        source: "banner",
        linkUrl: b.linkUrl,
        alt: b.alt || "Banner promocional",
      }));
    const fromSettings = s.hero.slides.map<HeroSlide>((sl) => ({
      ...sl,
      source: "settings",
    }));
    const all = [...fromBanners, ...fromSettings];
    if (all.length > 0) return all;

    /* Respaldo: campos legacy del hero de slide único */
    return [
      {
        id: "hero-legacy",
        badge: s.hero.badge,
        titleTop: s.hero.titleTop,
        titleHighlight: s.hero.titleHighlight,
        titleBottom: s.hero.titleBottom,
        description: s.hero.description,
        ctaLabel: s.hero.ctaLabel,
        ctaHref: "#categorias",
        image: s.hero.image,
        stats: s.hero.stats,
        source: "settings",
      },
    ];
  }, [banners, s.hero]);

  const [index, setIndex] = useState(0);
  const [hovering, setHovering] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false
  );

  /*
   * El sondeo en vivo (30 s) puede cambiar el número de slides: el índice
   * activo se mantiene válido derivándolo en render (sin setState en effect).
   */
  const activeIndex = Math.min(index, slides.length - 1);

  const go = useCallback(
    (dir: 1 | -1) => {
      setIndex(
        (i) =>
          (Math.min(i, slides.length - 1) + dir + slides.length) %
          slides.length
      );
    },
    [slides.length]
  );

  /* Auto-avance cada 7 s — pausado en hover o con movimiento reducido */
  useEffect(() => {
    if (hovering || reducedMotion || slides.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((i) => (Math.min(i, slides.length - 1) + 1) % slides.length);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(id);
  }, [hovering, reducedMotion, slides.length]);

  const active = slides[activeIndex];
  const isBanner = active.source === "banner";
  const ctaHref = active.ctaHref?.trim() || "#categorias";
  const isAnchor = ctaHref.startsWith("#");

  /* Tilt 3D con el ratón */
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 18 });
  const sy = useSpring(my, { stiffness: 60, damping: 18 });
  const rotateY = useTransform(sx, [-1, 1], [-9, 9]);
  const rotateX = useTransform(sy, [-1, 1], [7, -7]);
  const chipX = useTransform(sx, [-1, 1], [14, -14]);
  const chipY = useTransform(sy, [-1, 1], [10, -10]);

  const onMove = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    mx.set(((e.clientX - r.left) / r.width) * 2 - 1);
    my.set(((e.clientY - r.top) / r.height) * 2 - 1);
  };

  const scrollTo = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  return (
    <section
      id="inicio"
      aria-roledescription="carrusel"
      aria-label="Portada"
      onMouseMove={onMove}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      className="fu-grain relative overflow-hidden bg-gradient-to-b from-pearl via-pearl to-pearl-deep/60 pt-[68px]"
    >
      {/* Ambient glows */}
      <div
        aria-hidden
        className="absolute -left-40 top-16 h-[480px] w-[480px] rounded-full bg-gold-soft/50 blur-[130px]"
      />
      <div
        aria-hidden
        className="absolute -right-32 bottom-0 h-[420px] w-[420px] rounded-full bg-blush/40 blur-[120px]"
      />
      <div
        aria-hidden
        className="absolute right-[10%] top-[20%] h-72 w-72 rounded-full bg-ocean-soft/20 blur-[110px]"
      />

      {/* Giant watermark */}
      <span
        aria-hidden
        className="text-stroke-gold pointer-events-none absolute -bottom-10 left-1/2 -translate-x-1/2 select-none whitespace-nowrap font-serif text-[26vw] font-bold italic leading-none md:text-[19vw]"
      >
        F&U
      </span>

      <GoldSparkles className="z-10" />

      <div className="relative z-20 mx-auto grid max-w-7xl gap-14 px-4 pb-24 pt-10 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-8 lg:px-8 lg:pb-28 lg:pt-16">
        {/* Copy — crossfade por slide activo */}
        <div className="max-w-2xl">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active.id}
              initial={{ opacity: 0, x: 32 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.7, ease: EASE }}
            >
              {isBanner ? (
                /* Slide de banner programado: chip dorado + alt + Ver más */
                <div>
                  <div className="flex items-center gap-3">
                    <span className="h-px w-10 bg-gold/60" />
                    <span className="kicker inline-flex items-center rounded-full bg-gold-gradient px-4 py-1.5 text-[9px] text-ink shadow-[0_10px_25px_-12px_rgba(184,153,104,0.8)]">
                      {active.badge}
                    </span>
                  </div>
                  {active.alt && (
                    <h1 className="mt-6 font-serif text-[11vw] font-medium leading-[1.02] text-ink sm:text-5xl lg:text-6xl">
                      <span className="font-light italic text-ink/85">
                        {active.alt}
                      </span>
                    </h1>
                  )}
                  {active.linkUrl && (
                    <div className="mt-8">
                      <a
                        href={active.linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="focusable bg-gold-gradient group relative inline-flex h-[52px] items-center gap-3 overflow-hidden rounded-full px-8 text-[14px] font-semibold tracking-wide text-ink shadow-[0_18px_40px_-14px_rgba(184,153,104,0.65)] transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98]"
                      >
                        Ver más
                        <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                        <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/50 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                /* Slide editable: composición completa */
                <div>
                  <div className="flex items-center gap-3">
                    <span className="h-px w-10 bg-gold/60" />
                    <span className="kicker text-gold-deep">{active.badge}</span>
                  </div>

                  {/* AUDITORÍA A2 (revisada) — tamaños de la escala estándar
                   * (36→72px) en lugar de clamp() arbitrario: la clase
                   * arbitraria no existía en builds viejas y, con el CSS
                   * cacheado del navegador, el título quedaba diminuto.
                   * Utilidades estándar = presentes en cualquier build. */}
                  <h1 className="mt-6 font-serif font-medium leading-[0.98] text-ink text-4xl sm:text-5xl lg:text-6xl xl:text-7xl">
                    {active.titleTop}{" "}
                    <em className="text-gold-gradient font-semibold not-italic">
                      {active.titleHighlight}
                    </em>
                    <br />
                    <span className="font-light italic text-ink/80">
                      {active.titleBottom}
                    </span>
                  </h1>

                  <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-muted-foreground md:text-base">
                    {active.description}
                  </p>

                  <div className="mt-9 flex flex-wrap items-center gap-4">
                    {isAnchor ? (
                      <button
                        onClick={() => scrollTo(ctaHref.slice(1))}
                        className="focusable bg-gold-gradient group relative inline-flex h-[52px] items-center gap-3 overflow-hidden rounded-full px-8 text-[14px] font-semibold tracking-wide text-ink shadow-[0_18px_40px_-14px_rgba(184,153,104,0.65)] transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98]"
                      >
                        {active.ctaLabel}
                        <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                        <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/50 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                      </button>
                    ) : (
                      <Link
                        href={ctaHref}
                        className="focusable bg-gold-gradient group relative inline-flex h-[52px] items-center gap-3 overflow-hidden rounded-full px-8 text-[14px] font-semibold tracking-wide text-ink shadow-[0_18px_40px_-14px_rgba(184,153,104,0.65)] transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98]"
                      >
                        {active.ctaLabel}
                        <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                        <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/50 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                      </Link>
                    )}
                  </div>

                  {active.stats.length > 0 && (
                    <dl className="mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-ink/10 pt-7">
                      {active.stats.map((st) => (
                        <div key={st.l}>
                          <dt className="sr-only">{st.l}</dt>
                          <dd className="font-serif text-3xl font-semibold text-gold-gradient md:text-4xl">
                            {st.n}
                          </dd>
                          <dd className="mt-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                            {st.l}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottle composition — imagen con crossfade.
         * Entrada CSS (fu-reveal): visible en el primer render sin
         * esperar hidratación; los springs 3D viven en el hijo. */}
        <div
          className="fu-reveal fu-reveal-d2 relative mx-auto w-full max-w-[460px] lg:max-w-none"
          style={{ perspective: 1200 }}
        >
          <motion.div
            style={{
              rotateX,
              rotateY,
              transformStyle: "preserve-3d",
            }}
            className="relative"
          >
            {/* Glow */}
            <div
              aria-hidden
              className="absolute inset-8 rounded-full bg-gold-bright/25 blur-[90px]"
            />
            {/* Arch frame */}
            <motion.div
              animate={{ y: [0, -14, 0] }}
              transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
              className="relative mx-auto aspect-[3/4] max-h-[640px] w-full overflow-hidden rounded-b-[2.5rem] rounded-t-[999px] border border-gold/30 shadow-[0_60px_120px_-40px_rgba(139,111,71,0.5)]"
            >
              <AnimatePresence initial={false}>
                <motion.div
                  key={active.id}
                  initial={{ opacity: 0, x: 28 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -28 }}
                  transition={{ duration: 0.7, ease: EASE }}
                  className="absolute inset-0"
                >
                  <Image
                    src={active.image || "/products/hero-aureum.jpg"}
                    alt={
                      isBanner
                        ? (active.alt || "Banner promocional")
                        : "Perfume F&U edición destacada"
                    }
                    fill
                    priority={activeIndex === 0}
                    sizes="(max-width: 1024px) 90vw, 460px"
                    className="object-cover"
                  />
                </motion.div>
              </AnimatePresence>
              <div
                aria-hidden
                className="absolute inset-0 bg-gradient-to-t from-ink/25 via-transparent to-transparent"
              />
              {/* Inner shine */}
              <div
                aria-hidden
                className="absolute inset-0 rounded-b-[2.5rem] rounded-t-[999px] bg-gradient-to-br from-white/25 via-transparent to-transparent"
              />
            </motion.div>

            {/* Floating glass chips (3D depth) */}
            <motion.div
              style={{ translateX: chipX, translateY: chipY }}
              className="absolute -left-2 top-[16%] sm:left-[-6%]"
            >
              <motion.div
                animate={{ y: [0, -9, 0] }}
                transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 0.8 }}
                className="glass flex items-center gap-2.5 rounded-2xl px-4 py-3 shadow-lg"
              >
                <Sparkles className="h-4 w-4 text-gold-bright" />
                <div className="leading-tight">
                  <p className="text-[12px] font-semibold text-ink">
                    Eau de Parfum
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Elixir & Body Mist
                  </p>
                </div>
              </motion.div>
            </motion.div>

            <motion.div
              style={{ translateX: chipX, translateY: chipY }}
              className="absolute -right-2 top-[46%] sm:right-[-4%]"
            >
              <motion.div
                animate={{ y: [0, 10, 0] }}
                transition={{ duration: 6, repeat: Infinity, ease: "easeInOut", delay: 1.6 }}
                className="glass flex items-center gap-2.5 rounded-2xl px-4 py-3 shadow-lg"
              >
                <Clock className="h-4 w-4 text-gold-deep" />
                <div className="leading-tight">
                  <p className="text-[12px] font-semibold text-ink">
                    30 · 50 · 100 ml
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Tres formatos
                  </p>
                </div>
              </motion.div>
            </motion.div>

            <motion.div
              style={{ translateX: chipX, translateY: chipY }}
              className="absolute bottom-[6%] left-[8%]"
            >
              <motion.div
                animate={{ y: [0, -8, 0] }}
                transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut", delay: 2.3 }}
                className="rounded-full bg-ink/85 px-5 py-2.5 backdrop-blur"
              >
                <p className="kicker text-[9px] text-gold-soft">
                  {isBanner ? "Programado · Selección limitada" : "Selección oficial · Fragancias originales"}
                </p>
              </motion.div>
            </motion.div>
          </motion.div>
        </div>
      </div>

      {/* Controles del carrusel */}
      {slides.length > 1 && (
        <div className="absolute bottom-6 right-4 z-30 flex items-center gap-4 sm:right-6 lg:bottom-8 lg:right-8">
          <div className="flex items-center gap-2" role="tablist" aria-label="Slides de portada">
            {slides.map((sl, i) => (
              <button
                key={sl.id}
                onClick={() => setIndex(i)}
                role="tab"
                aria-label={`Ir al slide ${i + 1}`}
                aria-selected={i === activeIndex}
                className={cn(
                  "focusable h-2 rounded-full transition-all duration-300",
                  i === activeIndex
                    ? "w-7 bg-gold-gradient"
                    : "w-2 bg-ink/25 hover:bg-gold/60"
                )}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => go(-1)}
              aria-label="Slide anterior"
              className="focusable glass flex h-11 w-11 items-center justify-center rounded-full text-ink shadow-lg transition-all duration-300 hover:scale-110 active:scale-95 hover:text-gold-deep"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              onClick={() => go(1)}
              aria-label="Slide siguiente"
              className="focusable glass flex h-11 w-11 items-center justify-center rounded-full text-ink shadow-lg transition-all duration-300 hover:scale-110 active:scale-95 hover:text-gold-deep"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Scroll hint — visible de inmediato (sin animación: evita conflicto
       * de transform con el centrado -translate-x-1/2) */}
      <button
        onClick={() => scrollTo("destacados")}
        className="focusable absolute bottom-6 left-1/2 z-20 hidden -translate-x-1/2 flex-col items-center gap-1.5 text-muted-foreground transition-colors hover:text-gold-deep lg:flex"
        aria-label="Bajar a la colección destacada"
      >
        <span className="kicker text-[9px]">Descubre</span>
        <motion.span
          animate={{ y: [0, 6, 0] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        >
          <ArrowDown className="h-4 w-4" />
        </motion.span>
      </button>
    </section>
  );
}
