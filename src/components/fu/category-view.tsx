"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Percent,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FAMILY_ICON, TYPE_ICON } from "./meta";
import { ProductCard } from "./product-card";
import {
  FAMILY_LABEL,
  TYPE_LABEL,
  formatMXN,
  isOffer,
  type Product,
} from "@/lib/types";
import type { CategoryTheme } from "@/lib/themes";
import type { SiblingLink } from "@/lib/themes";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

type SortKey = "relevancia" | "precio-asc" | "precio-desc" | "valoracion";

export function CategoryView({
  theme,
  products,
  siblings,
  offers,
}: {
  theme: CategoryTheme;
  products: Product[];
  siblings: SiblingLink[];
  offers?: Product[];
}) {
  const [family, setFamily] = useState<string>("ALL");
  const [type, setType] = useState<string>("ALL");
  const [maxPrice, setMaxPrice] = useState<number>(0); // 0 = sin límite
  const [minRating, setMinRating] = useState<number>(0);
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState<SortKey>("relevancia");
  const [panelOpen, setPanelOpen] = useState(false);

  const families = useMemo(
    () => [...new Set(products.map((p) => p.family))],
    [products]
  );
  const types = useMemo(
    () => [...new Set(products.map((p) => p.type))],
    [products]
  );
  const priceCeil = useMemo(
    () => Math.max(...products.map((p) => p.price), 0),
    [products]
  );

  const filtered = useMemo(() => {
    let list = products.filter(
      (p) =>
        (family === "ALL" || p.family === family) &&
        (type === "ALL" || p.type === type) &&
        (maxPrice === 0 || p.price <= maxPrice) &&
        (minRating === 0 || p.rating >= minRating) &&
        (!inStock || p.sizes.some((s) => (s.stock ?? 0) > 0))
    );
    if (sort === "precio-asc") list = [...list].sort((a, b) => a.price - b.price);
    if (sort === "precio-desc") list = [...list].sort((a, b) => b.price - a.price);
    if (sort === "valoracion")
      list = [...list].sort((a, b) => b.rating - a.rating);
    return list;
  }, [products, family, type, maxPrice, minRating, inStock, sort]);

  const activeCount =
    (family !== "ALL" ? 1 : 0) +
    (type !== "ALL" ? 1 : 0) +
    (maxPrice > 0 ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (inStock ? 1 : 0);
  const hasFilters = activeCount > 0 || sort !== "relevancia";

  const resetFilters = () => {
    setFamily("ALL");
    setType("ALL");
    setMaxPrice(0);
    setMinRating(0);
    setInStock(false);
    setSort("relevancia");
  };

  return (
    <div className={cn("min-h-screen pb-20 pt-[68px]", theme.pageBg)}>
      {/* ---------- Banner ---------- */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className={cn(
            "absolute -left-40 top-10 h-[460px] w-[460px] rounded-full blur-[130px]",
            theme.bannerGlowA
          )}
        />
        <div
          aria-hidden
          className={cn(
            "absolute -right-32 bottom-0 h-[420px] w-[420px] rounded-full blur-[120px]",
            theme.bannerGlowB
          )}
        />

        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-8 lg:px-8 lg:pb-20 lg:pt-14">
          {/* Copy */}
          <div>
            <nav
              aria-label="Ruta de navegación"
              className="fu-reveal flex items-center gap-2 text-[12px] text-muted-foreground"
            >
              <Link href="/" className="transition-colors hover:text-gold-deep">
                Inicio
              </Link>
              <span aria-hidden>/</span>
              <span className={theme.accentText}>{theme.label}</span>
            </nav>

            <div className="fu-reveal fu-reveal-d1 mt-5 flex items-center gap-3">
              <span className={cn("h-px w-10 bg-current opacity-40", theme.accentText)} />
              <span className={cn("kicker text-[10px]", theme.kickerClass)}>
                {theme.caption}
              </span>
            </div>

            <h1
              className={cn(
                "fu-reveal fu-reveal-d2 mt-4 font-serif text-[15vw] font-medium leading-[0.95] sm:text-6xl lg:text-[84px]",
                theme.titleClass
              )}
            >
              {theme.tagline}
            </h1>

            <p className="fu-reveal fu-reveal-d3 mt-5 max-w-xl text-[14.5px] leading-relaxed text-muted-foreground md:text-[15px]">
              {theme.description}
            </p>

            <div className="fu-reveal fu-reveal-d4 mt-7 flex flex-wrap items-center gap-3">
              <span className="glass flex items-center gap-2 rounded-full px-4 py-2 text-[12px] font-medium text-ink shadow-sm">
                <Sparkles className={cn("h-3.5 w-3.5", theme.accentText)} />
                {products.length} piezas exclusivas
              </span>
              <span className="glass flex items-center gap-2 rounded-full px-4 py-2 text-[12px] font-medium text-ink shadow-sm">
                <Clock className={cn("h-3.5 w-3.5", theme.accentText)} />
                Por encargo · ~2 semanas
              </span>
              <span className="glass flex items-center gap-2 rounded-full px-4 py-2 text-[12px] font-medium text-ink shadow-sm">
                Entrega personal · Recogida con cita
              </span>
            </div>

            <div className="fu-reveal fu-reveal-d5 mt-8">
              <button
                onClick={() =>
                  document
                    .getElementById("piezas")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
                className={cn(
                  "focusable group inline-flex h-[52px] items-center gap-3 rounded-full px-8 text-[14px] font-semibold tracking-wide transition-transform duration-300 hover:scale-[1.03] active:scale-[0.98]",
                  theme.ctaClass
                )}
              >
                Ver las piezas
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </button>
            </div>
          </div>

          {/* Floating bottle — entrada CSS, sin esperar hidratación */}
          <div
            className="fu-reveal fu-reveal-d2 relative mx-auto w-full max-w-[380px] lg:max-w-none"
            style={{ perspective: 1100 }}
          >
            <motion.div
              animate={{ y: [0, -14, 0] }}
              transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
              className="relative mx-auto aspect-[4/5] w-full overflow-hidden rounded-b-[2.5rem] rounded-t-[999px] border border-white/60 bg-white/50 shadow-[0_60px_120px_-45px_rgba(42,31,38,0.35)] backdrop-blur"
            >
              <Image
                src={theme.image}
                alt={`Pieza insignia de la colección ${theme.label}`}
                fill
                priority
                sizes="(max-width: 1024px) 80vw, 380px"
                className="object-cover p-8 mix-blend-multiply"
              />
              <div
                aria-hidden
                className="absolute inset-0 rounded-b-[2.5rem] rounded-t-[999px] bg-gradient-to-br from-white/40 via-transparent to-transparent"
              />
            </motion.div>
            <motion.div
              animate={{ y: [0, 10, 0] }}
              transition={{ duration: 6, repeat: Infinity, ease: "easeInOut", delay: 1.4 }}
              className="glass absolute -right-1 top-[18%] flex items-center gap-2.5 rounded-2xl px-4 py-3 shadow-lg sm:right-[-5%]"
            >
              <Sparkles className={cn("h-4 w-4", theme.accentText)} />
              <div className="leading-tight">
                <p className="text-[12px] font-semibold text-ink">
                  Edición MMXXVI
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Selección oficial
                </p>
              </div>
            </motion.div>
            <div className="glass absolute bottom-[8%] left-[6%] rounded-full px-4 py-2 shadow-md">
              <p className="kicker text-[9px] text-ink/70">
                Fragancias originales
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Filtros + grid ---------- */}
      <section id="piezas" className="scroll-mt-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Barra rápida + orden */}
          <div
            className={cn(
              "flex flex-wrap items-center gap-2 rounded-[1.75rem] border p-4 shadow-[0_18px_44px_-30px_rgba(42,31,38,0.3)] backdrop-blur",
              theme.filterBarClass
            )}
          >
            <button
              onClick={() => setPanelOpen((v) => !v)}
              aria-expanded={panelOpen}
              className={cn(
                "focusable flex items-center gap-2 rounded-full border px-4 py-2 text-[12.5px] font-semibold transition-all duration-300",
                activeCount > 0
                  ? "border-transparent bg-ink text-pearl"
                  : "border-ink/15 bg-white text-ink hover:border-gold"
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filtros
              {activeCount > 0 && (
                <span className="rounded-full bg-pearl/25 px-1.5 text-[10px]">
                  {activeCount}
                </span>
              )}
            </button>
            <span className="kicker mr-1 text-[9px] text-muted-foreground">
              Familia
            </span>
            <FilterChip
              theme={theme}
              active={family === "ALL"}
              onClick={() => setFamily("ALL")}
            >
              Todas
            </FilterChip>
            {families.map((f) => {
              const Icon = FAMILY_ICON[f];
              return (
                <FilterChip
                  key={f}
                  theme={theme}
                  active={family === f}
                  onClick={() => setFamily(f)}
                >
                  {Icon && <Icon className="h-3.5 w-3.5" />}
                  {FAMILY_LABEL[f] ?? f}
                </FilterChip>
              );
            })}

            <label className="ml-auto flex items-center gap-2 text-[11.5px] text-muted-foreground">
              <span className="kicker text-[9px]">Ordenar</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                aria-label="Ordenar catálogo"
                className="focusable h-9 cursor-pointer rounded-full border border-ink/15 bg-white px-3 text-[12px] font-medium text-ink"
              >
                <option value="relevancia">Relevancia</option>
                <option value="precio-asc">Precio ↑</option>
                <option value="precio-desc">Precio ↓</option>
                <option value="valoracion">Mejor valoradas</option>
              </select>
            </label>
          </div>

          {/* Panel lateral de filtros + grid. La plantilla de dos columnas
           * SOLO aplica con el panel abierto: cerrado, el aside no se
           * renderiza y si el grid siguiera siendo de 2 columnas la
           * grilla de productos caería en la columna de 236px del
           * sidebar (bug de layout en todas las categorías). */}
          <div
            className={cn(
              "mt-6 gap-6",
              panelOpen ? "grid lg:grid-cols-[236px_1fr]" : "block"
            )}
          >
            <AnimatePresence initial={false}>
              {panelOpen && (
                <motion.aside
                  initial={{ opacity: 0, x: -16, height: 0 }}
                  animate={{ opacity: 1, x: 0, height: "auto" }}
                  exit={{ opacity: 0, x: -16, height: 0 }}
                  transition={{ duration: 0.4, ease: EASE }}
                  className="overflow-hidden lg:sticky lg:top-[84px] lg:self-start"
                  aria-label="Filtros del catálogo"
                >
                  <div className="fu-scroll rounded-[1.5rem] border border-ink/8 bg-white/85 p-5 shadow-[0_18px_44px_-30px_rgba(42,31,38,0.3)] backdrop-blur">
                    <div className="flex items-center justify-between">
                      <p className="kicker text-[9px] text-muted-foreground">
                        Filtros
                      </p>
                      {activeCount > 0 && (
                        <button
                          onClick={resetFilters}
                          className="focusable text-[11px] font-medium text-gold-deep underline underline-offset-4"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>

                    {/* Formato */}
                    <FilterGroup title="Formato">
                      <FilterChip theme={theme} active={type === "ALL"} onClick={() => setType("ALL")}>
                        Todos
                      </FilterChip>
                      {types.map((t) => {
                        const Icon = TYPE_ICON[t];
                        return (
                          <FilterChip
                            key={t}
                            theme={theme}
                            active={type === t}
                            onClick={() => setType(t)}
                          >
                            {Icon && <Icon className="h-3.5 w-3.5" />}
                            {TYPE_LABEL[t] ?? t}
                          </FilterChip>
                        );
                      })}
                    </FilterGroup>

                    {/* Precio máximo */}
                    <FilterGroup title={`Precio hasta ${maxPrice > 0 ? formatMXN(maxPrice) : "—"}`}>
                      <input
                        type="range"
                        min={0}
                        max={priceCeil}
                        step={5}
                        value={maxPrice}
                        onChange={(e) => setMaxPrice(Number(e.target.value))}
                        aria-label="Precio máximo"
                        className="focusable w-full accent-gold"
                      />
                      <div className="flex justify-between text-[10px] text-muted-foreground">
                        <span>$0</span>
                        <span>{formatMXN(priceCeil)}</span>
                      </div>
                    </FilterGroup>

                    {/* Valoración */}
                    <FilterGroup title="Valoración">
                      {[4, 3, 0].map((r) => (
                        <FilterChip
                          key={r}
                          theme={theme}
                          active={minRating === r}
                          onClick={() => setMinRating(r)}
                        >
                          {r > 0 ? `★ ${r}+` : "Todas"}
                        </FilterChip>
                      ))}
                    </FilterGroup>

                    {/* Stock */}
                    <FilterGroup title="Disponibilidad">
                      <FilterChip
                        theme={theme}
                        active={inStock}
                        onClick={() => setInStock((v) => !v)}
                      >
                        Solo disponible por encargo
                      </FilterChip>
                    </FilterGroup>

                    <button
                      onClick={() => setPanelOpen(false)}
                      className={cn(
                        "focusable mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-full text-[12px] font-semibold transition-transform duration-300 lg:hidden",
                        theme.ctaClass
                      )}
                    >
                      <X className="h-3.5 w-3.5" /> Cerrar filtros
                    </button>
                  </div>
                </motion.aside>
              )}
            </AnimatePresence>

            <div>
              <p className="font-mono text-[11px] tracking-[0.2em] text-muted-foreground">
                {filtered.length} {filtered.length === 1 ? "FRAGANCIA" : "FRAGANCIAS"}
                {activeCount > 0 ? " · FILTRADAS" : ""}
              </p>

              {filtered.length > 0 ? (
                /* Grid adaptable sin framer-motion layout: los wrappers
                 * motion + popLayout medían mal dentro del grid y colapsaban
                 * las columnas a min-content (tarjetas estrechas, texto en
                 * vertical, imágenes a altura 0). Entrada CSS (fu-reveal) y
                 * última fila centrada, igual que las secciones del inicio. */
                <div className="mt-5 flex flex-wrap justify-center gap-4 lg:gap-6">
                  {filtered.map((p, i) => (
                    <div
                      key={p.id}
                      className="fu-reveal w-[calc(50%-8px)] md:w-[calc(33.333%-10.7px)] xl:w-[calc(25%-18px)]"
                      style={{ animationDelay: `${Math.min(i * 0.05, 0.3)}s` }}
                    >
                      <ProductCard product={p} compact />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-8 flex flex-col items-center justify-center rounded-[2rem] border border-dashed border-gold/40 bg-white/60 px-6 py-16 text-center">
                  <p className="font-serif text-2xl italic text-ink">
                    No encontramos esa combinación
                  </p>
                  <p className="mt-2 max-w-sm text-[13px] text-muted-foreground">
                    Prueba con otra familia olfativa o limpia los filtros.
                  </p>
                  <button
                    onClick={resetFilters}
                    className={cn(
                      "focusable mt-6 rounded-full px-7 py-3 text-[13px] font-semibold transition-transform duration-300 hover:scale-105",
                      theme.ctaClass
                    )}
                  >
                    Ver toda la colección
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Ofertas (solo kits) ---------- */}
      {offers && offers.length > 0 && (
        <section className="mt-16 lg:mt-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blush text-ink">
                <Percent className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-serif text-3xl font-semibold text-ink">
                  Ofertas del mes
                </h2>
                <p className="text-[12.5px] text-muted-foreground">
                  Piezas seleccionadas con descuento — limitadas mientras dure el lote.
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-4 lg:gap-6">
              {offers.map((p) => (
                <div
                  key={p.id}
                  className="w-[calc(50%-8px)] md:w-[calc(33.333%-10.7px)] xl:w-[calc(25%-18px)]"
                >
                  <ProductCard product={p} compact />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- Sigue explorando ---------- */}
      {siblings.length > 0 && (
        <section className="mt-16 lg:mt-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="hairline mb-10" />
            <h2 className="kicker text-[10px] text-muted-foreground">
              Sigue explorando
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {siblings.map((s, i) => (
                <div
                  key={s.key}
                  className="fu-reveal"
                  style={{ animationDelay: `${i * 0.08}s` }}
                >
                  <Link
                    href={s.href}
                    className={cn(
                      "focusable group flex items-center justify-between rounded-2xl border border-ink/8 bg-white/80 px-5 py-4 shadow-sm backdrop-blur transition-all duration-300 hover:-translate-y-1 hover:shadow-lg",
                      s.key === "MUJER" && "hover:border-gold/50",
                      s.key === "HOMBRE" && "hover:border-silver-deep/40",
                      s.key === "UNISEX" && "hover:border-ocean-bright/40",
                      s.key === "KIT" && "hover:border-blush/70",
                      s.key === "NOVEDADES" && "hover:border-gold/50"
                    )}
                  >
                    <div>
                      <p className="flex items-center gap-2 font-serif text-lg italic text-ink">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ background: s.dot }}
                        />
                        {s.label}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {s.caption}
                      </p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-ink/50 transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-gold-deep" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Encargo notice */}
      <div className="mx-auto mt-16 max-w-3xl px-4 sm:px-6">
        <div className="flex items-start gap-3 rounded-2xl border border-gold/35 bg-white/70 p-5 backdrop-blur">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" />
          <p className="text-[12.5px] leading-relaxed text-ink/80">
            <strong className="font-semibold">Colección por encargo.</strong>{" "}
            Cada fragancia original se reserva con un anticipo del 50% después
            de tu pedido — lista en ~2 semanas y el 50% restante se paga al
            entregar. Entrega personal (recogida con cita),{" "}
            {products.length > 0 && (
              <>
                desde {formatMXN(Math.min(...products.map((p) => p.price)))}{" "}
              </>
            )}
            <em>no hacemos envíos.</em>
          </p>
        </div>
      </div>
    </div>
  );
}

function FilterGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-4 first:mt-3">
      <p className="kicker mb-2 text-[8.5px] text-muted-foreground">{title}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function FilterChip({
  theme,
  active,
  onClick,
  children,
}: {
  theme: CategoryTheme;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "focusable flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-all duration-300",
        active ? theme.chipActive : "border-ink/12 bg-white/80 text-ink/75",
        !active && theme.chipHover
      )}
    >
      {children}
    </button>
  );
}
