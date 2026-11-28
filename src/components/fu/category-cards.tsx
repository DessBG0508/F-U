"use client";

import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { CATEGORY_DOT, CATEGORY_LABEL, type Product } from "@/lib/types";
import { CATEGORY_LOGO_BG, THEMES, THEME_ORDER } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { FuLogo, FU_LOGO_ASPECT } from "./fu-logo";
import { useSettings } from "./settings-provider";
import { SectionHeader } from "./section-header";

/**
 * Tarjetas de colección — cada una enlaza a su propio
 * apartado (/mujer, /hombre, /unisex, /kits) con su paleta temática.
 *
 * El emblema F&U (frasco + filigranas) se tiñe automáticamente con la
 * paleta de cada categoría (máscara CSS + degradado de fondo) y cada
 * tarjeta lista nombres reales de perfumes de su colección.
 */
export function CategoryCards({ products = [] }: { products?: Product[] }) {
  const s = useSettings();
  const cards = THEME_ORDER.filter((k) => k !== "NOVEDADES").map((k) => {
    const t = THEMES[k];
    const inCat = products.filter((p) => p.category === k);
    const names = inCat.slice(0, 3).map((p) => p.name);
    return {
      category: k,
      href: t.href,
      blob:
        k === "MUJER"
          ? "bg-gold-soft/70"
          : k === "HOMBRE"
            ? "bg-silver/60"
            : k === "UNISEX"
              ? "bg-ocean-soft/50"
              : "bg-blush/60",
      border:
        k === "MUJER"
          ? "hover:border-gold/50"
          : k === "HOMBRE"
            ? "hover:border-silver-deep/50"
            : k === "UNISEX"
              ? "hover:border-ocean-bright/40"
              : "hover:border-blush/70",
      chip: k === "KIT" ? "-20% en sets" : undefined,
      count: inCat.length,
      names,
    };
  });

  return (
    <section id="categorias" className="relative py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          index="02 / 06"
          title={s.collections.title}
          sub={s.collections.sub}
        />

        <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card, i) => {
            const theme = THEMES[card.category];
            /* Entrada CSS (fu-reveal) escalonada — visible sin esperar
             * hidratación; framer-motion solo anima el hover. */
            return (
              <div
                key={card.category}
                className="fu-reveal"
                style={{ animationDelay: `${i * 0.09}s` }}
              >
                <motion.div whileHover={{ y: -10 }} className={card.border}>
                <Link
                  href={card.href}
                  className="focusable group relative block rounded-[2rem] border border-black/5 bg-white p-2 pb-6 text-left shadow-[0_20px_50px_-30px_rgba(42,31,38,0.3)] transition-shadow duration-500 hover:shadow-[0_40px_80px_-36px_rgba(139,111,71,0.45)]"
                  aria-label={`Ver colección ${CATEGORY_LABEL[card.category]}`}
                >
                  {/* Chromatic blob */}
                  <span
                    aria-hidden
                    className={`absolute -inset-3 -z-10 rounded-[2.5rem] ${card.blob} opacity-40 blur-2xl transition-opacity duration-500 group-hover:opacity-80`}
                  />
                  {/* Arch frame con emblema F&U teñido por categoría */}
                  <div className="relative overflow-hidden rounded-b-[1.5rem] rounded-t-[9rem] bg-pearl">
                    <div className="relative flex aspect-[4/5] items-center justify-center p-7 sm:p-9">
                      {/* Halo cromático tras el emblema */}
                      <span
                        aria-hidden
                        className={`absolute inset-6 rounded-full ${card.blob} opacity-35 blur-2xl transition-opacity duration-500 group-hover:opacity-70`}
                      />
                      <FuLogo
                        title={`Emblema F&U — colección ${CATEGORY_LABEL[card.category]}`}
                        className={cn(
                          "relative w-[82%] max-w-[240px] transition-transform duration-700 ease-out group-hover:scale-[1.07]",
                          CATEGORY_LOGO_BG[card.category]
                        )}
                        style={{ aspectRatio: FU_LOGO_ASPECT }}
                      />
                    </div>
                    <span
                      aria-hidden
                      className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white to-transparent"
                    />
                  </div>

                  {/* Chip de descuento — FUERA del contenedor en arco:
                   * el radius de 9rem con overflow-hidden recortaba el
                   * badge en la esquina superior derecha. */}
                  {card.chip && (
                    <span className="absolute right-4 top-4 z-10 whitespace-nowrap rounded-full bg-blush px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink shadow-md">
                      {card.chip}
                    </span>
                  )}

                  <div className="px-4 pt-5">
                    <div className="mt-0.5 flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ background: CATEGORY_DOT[card.category] }}
                      />
                      <span className="kicker text-[9px] text-muted-foreground">
                        Colección F&U · {card.count}{" "}
                        {card.count === 1 ? "pieza" : "piezas"}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <h3 className="font-serif text-[28px] italic leading-none text-ink">
                        {CATEGORY_LABEL[card.category]}
                      </h3>
                      <span
                        className={cn(
                          "flex h-9 w-9 items-center justify-center rounded-full border border-ink/10 text-ink transition-all duration-300",
                          theme.navActiveClass
                        )}
                      >
                        <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:-rotate-45" />
                      </span>
                    </div>
                    {/* Nombres reales del catálogo — el inicio nunca se
                     * ve vacío y cada colección se anticipa desde aquí */}
                    {card.names.length > 0 ? (
                      <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                        {card.names.join(" · ")}
                        {card.count > card.names.length
                          ? ` +${card.count - card.names.length} más`
                          : ""}
                      </p>
                    ) : (
                      <p className="mt-2 text-[12px] text-muted-foreground">
                        Ver colección · apartado {card.href}
                      </p>
                    )}
                  </div>
                </Link>
                </motion.div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
