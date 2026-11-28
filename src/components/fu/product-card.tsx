"use client";

import { motion } from "framer-motion";
import { ArrowUpRight, Heart, Plus, ShoppingBag } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import {
  discountPct,
  formatMXN,
  isOffer,
  type Product,
} from "@/lib/types";
import { FAMILY_ICON, TYPE_ICON } from "./meta";
import { FAMILY_LABEL, TYPE_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ProductCard({
  product,
  index = 0,
  compact = false,
}: {
  product: Product;
  index?: number;
  compact?: boolean;
}) {
  const openProduct = useStore((s) => s.openProduct);
  const addToCart = useStore((s) => s.addToCart);
  const toggleWishlist = useStore((s) => s.toggleWishlist);
  const wishlisted = useStore((s) =>
    s.wishlist.some((w) => w.productId === product.id)
  );

  const off = isOffer(product);
  const pct = discountPct(product);
  const defaultSize = product.sizes[product.sizes.length - 1];
  const fromPrice = Math.min(...product.sizes.map((s) => s.price));
  const mls = product.sizes.map((s) => s.ml);
  /* Móvil: lista compacta "30–100 ml" — la lista completa "30 · 50 · 100 ml"
   * partía en 2-3 líneas y hacía la tarjeta ilegible. */
  const sizesLabelFull =
    product.sizes.length > 1
      ? mls.join(" · ") + " ml"
      : (product.sizes[0].label ?? `${product.sizes[0].ml} ml`);
  const sizesLabelCompact =
    product.sizes.length > 1
      ? `${Math.min(...mls)}–${Math.max(...mls)} ml`
      : sizesLabelFull;
  const FamilyIcon = FAMILY_ICON[product.family];
  const TypeIcon = TYPE_ICON[product.type];
  const totalStock = product.sizes.reduce((a, s) => a + (s.stock ?? 0), 0);
  const lowStock = totalStock > 0 && product.sizes.some((s) => (s.stock ?? 0) > 0 && (s.stock ?? 0) < 5);

  const quickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (totalStock <= 0) {
      toast.error("Sin disponibilidad — consulta con nosotros");
      return;
    }
    addToCart(product, defaultSize, 1);
    toast.success(`${product.name} · ${defaultSize.label ?? `${defaultSize.ml} ml`} añadido`, {
      description: "Pieza por encargo — lista en ~2 semanas",
    });
  };

  return (
    /* Entrada CSS (fu-reveal) con stagger por índice: la tarjeta es
     * visible en cuanto llega el HTML, sin esperar hidratación.
     * framer-motion queda solo para hover/layout (interacción). */
    <div
      className="fu-reveal"
      style={{
        animationDelay: compact ? "0s" : `${Math.min(index * 0.05, 0.25)}s`,
      }}
    >
      <motion.article
        layout
        whileHover={{ y: -6 }}
        onClick={() => openProduct(product)}
        className="group relative cursor-pointer rounded-[1.6rem] border border-black/5 bg-white/80 p-2.5 shadow-[0_14px_40px_-28px_rgba(42,31,38,0.35)] backdrop-blur transition-shadow duration-500 hover:shadow-[0_36px_70px_-30px_rgba(139,111,71,0.5)]"
        role="button"
        tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openProduct(product);
        }
      }}
      aria-label={`${product.name}, ${formatMXN(product.price)}`}
    >
      {/* Image */}
      <div className="relative overflow-hidden rounded-[1.2rem] bg-gradient-to-b from-white to-pearl-deep/70">
        <div className="relative aspect-square">
          <Image
            src={product.image}
            alt={`${product.name} — ${product.subtitle}`}
            fill
            sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 300px"
            className="object-contain p-4 mix-blend-multiply transition-transform duration-700 ease-out group-hover:scale-[1.08]"
          />
        </div>

        {/* Badges */}
        <div className="absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5">
          {product.isNew && (
            <span className="rounded-full bg-gold-gradient px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-ink shadow-sm">
              Nuevo
            </span>
          )}
          {off && (
            <span className="rounded-full bg-ink px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.16em] text-gold-soft shadow-sm">
              −{pct}%
            </span>
          )}
          {totalStock <= 0 ? (
            <span className="rounded-full border border-destructive/30 bg-white/95 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-destructive shadow-sm">
              Agotado
            </span>
          ) : lowStock ? (
            <span className="rounded-full border border-gold-line bg-white/95 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-gold-deep shadow-sm">
              Últimas uds
            </span>
          ) : null}
        </div>

        {/* Heart */}
        <motion.button
          whileTap={{ scale: 0.82 }}
          onClick={(e) => {
            e.stopPropagation();
            toggleWishlist(product);
            toast(
              wishlisted ? "Eliminado de tu wishlist" : "Guardado en tu wishlist",
              { icon: wishlisted ? "🤍" : "💛" }
            );
          }}
          aria-label={
            wishlisted ? "Quitar de wishlist" : "Añadir a wishlist"
          }
          aria-pressed={wishlisted}
          className={cn(
            "focusable absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full shadow-sm backdrop-blur transition-all duration-300",
            wishlisted
              ? "bg-white text-gold-bright"
              : "bg-white/70 text-ink/60 hover:bg-white hover:text-gold-deep"
          )}
        >
          <Heart
            className={cn(
              "h-[17px] w-[17px] transition-all duration-300",
              wishlisted && "fill-gold-bright"
            )}
          />
        </motion.button>

        {/* Quick add */}
        <button
          onClick={quickAdd}
          aria-label={`Añadir ${product.name} al carrito`}
          className="focusable bg-gold-gradient absolute bottom-2.5 right-2.5 flex h-11 w-11 translate-y-2 items-center justify-center rounded-full text-ink opacity-0 shadow-[0_10px_25px_-8px_rgba(184,153,104,0.8)] transition-all duration-400 hover:scale-110 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 max-sm:translate-y-0 max-sm:opacity-100"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>

      {/* Info */}
      <div className="px-2 pb-1.5 pt-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            {/* Nombre en 2 líneas máx.: en móvil (2 columnas) el nombre
             * truncado era ilegible — no se percibía qué perfume es. */}
            <h3 className="line-clamp-2 font-serif text-[16px] font-semibold leading-snug text-ink sm:text-[19px] sm:leading-tight">
              {product.name}
            </h3>
            <p className="mt-0.5 line-clamp-1 font-serif text-[12px] italic text-gold-deep sm:text-[13px]">
              {product.subtitle}
            </p>
          </div>
          <div className="shrink-0 text-right">
            {off && product.comparePrice && (
              <p className="text-[11px] text-muted-foreground line-through">
                {formatMXN(product.comparePrice)}
              </p>
            )}
            <p className="font-serif text-[17px] font-semibold text-ink sm:text-[19px]">
              {formatMXN(product.price)}
            </p>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {FamilyIcon && (
            <span className="flex shrink-0 items-center gap-1 rounded-full border border-ink/10 bg-pearl px-2 py-1 text-[10px] font-medium text-ink/70">
              <FamilyIcon className="h-3 w-3 text-gold-deep" />
              {FAMILY_LABEL[product.family] ?? product.family}
            </span>
          )}
          {TypeIcon && (
            <span className="hidden shrink-0 items-center gap-1 rounded-full border border-ink/10 bg-pearl px-2 py-1 text-[10px] font-medium text-ink/70 sm:flex">
              <TypeIcon className="h-3 w-3 text-gold-deep" />
              {TYPE_LABEL[product.type] ?? product.type}
            </span>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] tracking-wide text-muted-foreground">
            <span className="hidden sm:inline">{sizesLabelFull}</span>
            <span className="sm:hidden">{sizesLabelCompact}</span>
          </span>
          <span className="shrink-0 text-[10.5px] text-muted-foreground">
            desde {formatMXN(fromPrice)}
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="text-[10.5px] italic text-gold-deep/80">
            <span className="hidden sm:inline">por encargo · ~2 semanas</span>
            <span className="sm:hidden">por encargo</span>
          </p>
          <Link
            href={`/producto/${product.slug}`}
            onClick={(e) => e.stopPropagation()}
            className="focusable flex shrink-0 items-center gap-1 rounded-full border border-ink/10 bg-white px-2.5 py-1 text-[9.5px] font-semibold text-ink/70 transition-colors hover:border-gold hover:text-gold-deep"
            aria-label={`Ver ficha completa de ${product.name}`}
          >
            Ficha
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Hover ring */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[1.6rem] ring-1 ring-inset ring-transparent transition-all duration-500 group-hover:ring-gold/40"
      />
      <ShoppingBag
        aria-hidden
        className="sr-only"
      />
      </motion.article>
    </div>
  );
}
