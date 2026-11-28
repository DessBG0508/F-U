"use client";

import { ArrowUpRight } from "lucide-react";
import { motion } from "framer-motion";
import { FAMILY_LABEL, formatMXN, type Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SectionHeader } from "./section-header";

/**
 * ÍNDICE DE FRAGANCIAS — lista editorial con el nombre de cada perfume
 * (menú de perfumería clásica): número, nombre, acorde, familia y precio.
 * Responde al feedback "el inicio se ve muy vacío": llena la página con
 * contenido real del catálogo y da a Google texto con los nombres de las
 * 17 fragancias. Cada fila abre la ficha del producto.
 */

const EASE = [0.22, 1, 0.36, 1] as const;

export function FragranceIndex({
  products,
  onSelect,
}: {
  products: Product[];
  onSelect: (p: Product) => void;
}) {
  const items = products.filter((p) => p.active !== false);
  if (items.length === 0) return null;

  return (
    <section id="indice" className="relative py-16 lg:py-24">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold/40 to-transparent"
      />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeader
          index="03 / 06"
          title="El índice de la casa"
          sub="Cada fragancia por su nombre: acorde distintivo, familia olfativa y precio. Toca una para ver su ficha completa."
        />

        <ul className="fu-reveal fu-reveal-d1 mt-10 grid gap-x-10 md:grid-cols-2">
          {items.map((p, i) => (
            <motion.li
              key={p.id}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.45, ease: EASE, delay: Math.min(i * 0.04, 0.4) }}
            >
              <button
                onClick={() => onSelect(p)}
                aria-label={`Ver ficha de ${p.name}`}
                className="focusable group flex w-full items-baseline gap-4 border-b border-ink/8 py-4 text-left transition-colors hover:border-gold/50"
              >
                <span className="shrink-0 font-mono text-[10px] tracking-widest text-muted-foreground/70">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    <span className="font-serif text-xl font-medium tracking-wide text-ink transition-colors group-hover:text-gold-deep md:text-[22px]">
                      {p.name}
                    </span>
                    {p.subtitle && (
                      <span className="text-[12px] italic text-muted-foreground">
                        {p.subtitle}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] uppercase tracking-[0.13em] text-muted-foreground">
                    <span>{p.family ? FAMILY_LABEL[p.family] ?? p.family : ""}</span>
                    {p.isNew && (
                      <span className="rounded-full bg-gold-gradient px-2.5 py-0.5 text-[9px] font-semibold normal-case tracking-wide text-ink">
                        Nuevo
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-[13px] font-medium text-ink">
                    {formatMXN(p.price)}
                  </span>
                  <ArrowUpRight
                    className={cn(
                      "h-4 w-4 text-muted-foreground/50 transition-all duration-300",
                      "group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-gold-deep"
                    )}
                  />
                </span>
              </button>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}
