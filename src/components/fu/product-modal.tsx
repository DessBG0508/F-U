"use client";

import { motion } from "framer-motion";
import {
  Clock,
  Heart,
  Layers,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  Waves,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import {
  CATEGORY_DOT,
  CATEGORY_LABEL,
  discountPct,
  formatMXN,
  isOffer,
  type Product,
  type SizeOption,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { FAMILY_LABEL, TYPE_LABEL } from "@/lib/types";
import { sizeImageFor } from "@/lib/settings";
import { FAMILY_ICON, TYPE_ICON } from "./meta";
import { useSettings } from "./settings-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export function ProductModal() {
  const activeProduct = useStore((s) => s.activeProduct);
  const closeProduct = useStore((s) => s.closeProduct);

  if (!activeProduct) {
    return null;
  }

  return (
    <Dialog open onOpenChange={(v) => !v && closeProduct()}>
      <DialogContent
        showCloseButton={false}
        className="fu-scroll max-h-[92dvh] gap-0 overflow-y-auto rounded-[2rem] border-black/10 p-0 sm:max-w-[calc(100vw-2rem)] lg:max-h-[92vh] lg:max-w-5xl lg:overflow-hidden"
      >
        <ProductModalBody key={activeProduct.id} product={activeProduct} />
      </DialogContent>
    </Dialog>
  );
}

function ProductModalBody({ product: p }: { product: Product }) {
  const closeProduct = useStore((s) => s.closeProduct);
  const addToCart = useStore((s) => s.addToCart);
  const toggleWishlist = useStore((s) => s.toggleWishlist);
  const settings = useSettings();
  const wishlisted = useStore((s) =>
    s.wishlist.some((w) => w.productId === p.id)
  );

  const [size, setSize] = useState<SizeOption>(
    p.sizes[p.sizes.length - 1] ?? p.sizes[0]
  );

  /* Imagen del formato seleccionado (misma fuente que la miniatura
   * "Formato disponible"): al cambiar los ml la imagen principal del
   * producto también cambia, con fundido suave. */
  const sizeImage = sizeImageFor(settings, size.ml, size.image);

  const off = isOffer(p);
  const pct = discountPct(p);
  const FamilyIcon = FAMILY_ICON[p.family];
  const TypeIcon = TYPE_ICON[p.type];

  const handleAdd = () => {
    addToCart(p, size, 1);
    toast.success(`${p.name} · ${size.label ?? `${size.ml} ml`} añadido`, {
      description: "Pieza por encargo — lista en ~2 semanas",
    });
  };

  return (
    <>
      <DialogTitle className="sr-only">{p.name}</DialogTitle>
      <DialogDescription className="sr-only">
        {p.subtitle}, {CATEGORY_LABEL[p.category]} · {formatMXN(p.price)}
      </DialogDescription>

      {/* Close */}
      <button
        onClick={closeProduct}
        aria-label="Cerrar"
        className="focusable glass absolute right-3.5 top-3.5 z-30 flex h-10 w-10 items-center justify-center rounded-full text-ink shadow-md transition-transform duration-300 hover:scale-110"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="grid lg:max-h-[86vh] lg:grid-cols-[0.95fr_1.05fr]">
        {/* Visual panel */}
        <div
          className={cn(
            "relative flex items-center justify-center overflow-hidden p-8 pb-0 lg:p-10",
            p.category === "MUJER" &&
              "bg-gradient-to-br from-gold-soft/50 to-pearl",
            p.category === "HOMBRE" &&
              "bg-gradient-to-br from-silver-soft to-pearl",
            p.category === "UNISEX" &&
              "bg-gradient-to-br from-ocean-soft/25 to-pearl",
            p.category === "KIT" && "bg-gradient-to-br from-blush/40 to-pearl"
          )}
        >
          <div
            aria-hidden
            className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold-bright/20 blur-[80px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, rotate: -2 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="relative"
          >
            <motion.div
              animate={{ y: [0, -10, 0] }}
              transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
              className="relative h-[270px] w-[270px] overflow-hidden rounded-[2rem] bg-white shadow-[0_40px_80px_-30px_rgba(139,111,71,0.5)] sm:h-[340px] sm:w-[340px]"
            >
              {/* Fundido al cambiar de tamaño: la imagen principal muestra
               * siempre el formato (ml) seleccionado. */}
              <motion.div
                key={sizeImage}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0"
              >
                <Image
                  src={sizeImage}
                  alt={`${p.name} — formato ${size.label ?? `${size.ml} ml`}`}
                  fill
                  priority
                  sizes="(max-width: 640px) 80vw, 380px"
                  className="object-contain p-6 mix-blend-multiply"
                />
              </motion.div>
            </motion.div>
            {/* floating chips */}
            <div className="glass absolute -right-5 top-8 flex items-center gap-1.5 rounded-full px-3 py-1.5 shadow-md">
              <Clock className="h-3 w-3 text-gold-deep" />
              <span className="text-[10px] font-medium text-ink">
                {p.duration}
              </span>
            </div>
            <div className="glass absolute -left-5 bottom-10 flex items-center gap-1.5 rounded-full px-3 py-1.5 shadow-md">
              <Waves className="h-3 w-3 text-gold-deep" />
              <span className="text-[10px] font-medium text-ink">
                Proyección {p.projection.toLowerCase()}
              </span>
            </div>
          </motion.div>
        </div>

        {/* Details — en móvil el scroll lo lleva el dialog completo;
         * en desktop vuelve el panel interno con su propio scroll. */}
        <div className="fu-scroll space-y-5 p-6 lg:max-h-[86vh] lg:overflow-y-auto lg:p-9">
          {/* Chips */}
          <div className="flex flex-wrap items-center gap-2 pr-10">
            <span className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[10.5px] font-medium text-pearl">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: CATEGORY_DOT[p.category] }}
              />
              {CATEGORY_LABEL[p.category]}
            </span>
            {FamilyIcon && (
              <span className="flex items-center gap-1.5 rounded-full border border-ink/12 bg-white px-3 py-1.5 text-[10.5px] font-medium text-ink/75">
                <FamilyIcon className="h-3.5 w-3.5 text-gold-deep" />
                {FAMILY_LABEL[p.family]}
              </span>
            )}
            {TypeIcon && (
              <span className="flex items-center gap-1.5 rounded-full border border-ink/12 bg-white px-3 py-1.5 text-[10.5px] font-medium text-ink/75">
                <TypeIcon className="h-3.5 w-3.5 text-gold-deep" />
                {TYPE_LABEL[p.type]}
              </span>
            )}
          </div>

          <div>
            <h2 className="font-serif text-4xl font-semibold leading-tight text-ink lg:text-[44px]">
              {p.name}
            </h2>
            <p className="mt-1 font-serif text-lg italic text-gold-deep">
              {p.subtitle}
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <span className="flex items-center gap-0.5" aria-hidden>
                {[1, 2, 3, 4, 5].map((i) => (
                  <Star
                    key={i}
                    className={cn(
                      "h-3.5 w-3.5",
                      i <= Math.round(p.rating)
                        ? "fill-gold-bright text-gold-bright"
                        : "text-ink/20"
                    )}
                  />
                ))}
              </span>
              <span className="text-[12px] text-muted-foreground">
                {p.rating.toFixed(1)} · {p.reviews} reseñas
              </span>
            </div>
          </div>

          <p className="text-[14px] leading-relaxed text-muted-foreground">
            {p.description}
          </p>

          {/* Price — moneda explícita MXN (solicitud cliente) */}
          <div className="flex items-end gap-3">
            <p className="font-serif text-[40px] font-semibold leading-none text-ink">
              {formatMXN(size.price)}{" "}
              <span className="text-[14px] font-normal tracking-wide text-muted-foreground">MXN</span>
            </p>
            {off && p.comparePrice && (
              <div className="pb-1">
                <p className="text-[13px] text-muted-foreground line-through">
                  {formatMXN(p.comparePrice)}
                </p>
                <p className="text-[11px] font-semibold text-gold-deep">
                  −{pct}% hoy
                </p>
              </div>
            )}
          </div>

          {/* Sizes con imagen ilustrativa del formato */}
          <div>
            <p className="kicker mb-2.5 text-[9px] text-muted-foreground">
              Tamaño
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex flex-wrap gap-2">
                {p.sizes.map((s) => (
                  <button
                    key={s.ml}
                    onClick={() => setSize(s)}
                    aria-pressed={size.ml === s.ml}
                    className={cn(
                      "focusable rounded-full border px-4 py-2.5 text-[12.5px] font-medium transition-all duration-300",
                      size.ml === s.ml
                        ? "border-transparent bg-ink text-pearl shadow-[0_10px_22px_-10px_rgba(42,31,38,0.7)]"
                        : "border-ink/15 bg-white text-ink/80 hover:border-gold hover:text-gold-deep"
                    )}
                  >
                    {s.label ?? `${s.ml} ml`} · {formatMXN(s.price)}
                  </button>
                ))}
              </div>

              {/* Imagen alusiva al tamaño seleccionado */}
              <div className="relative flex items-center gap-3 rounded-2xl border border-ink/8 bg-white/70 p-2.5 pr-4">
                <span className="relative h-[74px] w-[74px] shrink-0 overflow-hidden rounded-xl bg-white">
                  <Image
                    src={sizeImageFor(settings, size.ml, size.image)}
                    alt={`Formato ${size.label ?? `${size.ml} ml`}`}
                    fill
                    sizes="74px"
                    className="object-contain p-1 mix-blend-multiply"
                  />
                </span>
                <div className="leading-tight">
                  <p className="font-serif text-[17px] italic text-ink">
                    {size.label ?? `${size.ml} ml`}
                  </p>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    Formato disponible
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Olfactory pyramid */}
          <div className="rounded-2xl border border-ink/8 bg-white/70 p-4">
            <p className="kicker mb-3 text-[9px] text-muted-foreground">
              Pirámide olfativa
            </p>
            <div className="space-y-3">
              {[
                { icon: Sparkles, label: "Salida", notes: p.notesTop },
                { icon: Heart, label: "Corazón", notes: p.notesHeart },
                { icon: Layers, label: "Fondo", notes: p.notesBase },
              ].map((row) => (
                <div key={row.label} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold-soft/60">
                    <row.icon className="h-3.5 w-3.5 text-gold-deep" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink/70">
                      {row.label}
                    </p>
                    <p className="text-[13px] text-ink/85">{row.notes}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Made to order notice */}
          <div className="flex items-start gap-3 rounded-2xl border border-gold/35 bg-gold-soft/25 p-4">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" />
            <p className="text-[12.5px] leading-relaxed text-ink/80">
              <strong className="font-semibold">Pieza por encargo.</strong> Se
              aparta con el <strong>50% de anticipo</strong>; el resto se paga
              al entregar. Lista en ~2 semanas — entrega personal (recogida
              con cita), <em>no hacemos envíos</em>.
            </p>
          </div>

          {/* Ficha completa */}
          <Link
            href={`/producto/${p.slug}`}
            onClick={() => closeProduct()}
            className="focusable flex items-center justify-center gap-1.5 text-[12px] font-medium text-ink/70 underline-offset-4 transition-colors hover:text-gold-deep hover:underline"
          >
            Ver ficha completa · variantes, notas y reseñas
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>

          {/* Actions */}
          <div className="flex gap-2.5 pt-1">
            <button
              onClick={handleAdd}
              className="focusable bg-gold-gradient group relative flex h-[52px] flex-1 items-center justify-center gap-2.5 overflow-hidden rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98]"
            >
              <ShoppingBag className="h-4 w-4" />
              Añadir a tu selección
              <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/50 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
            </button>
            <motion.button
              whileTap={{ scale: 0.85 }}
              onClick={() => {
                toggleWishlist(p);
                toast(
                  wishlisted
                    ? "Eliminado de tu wishlist"
                    : "Guardado en tu wishlist",
                  { icon: wishlisted ? "🤍" : "💛" }
                );
              }}
              aria-label="Alternar wishlist"
              aria-pressed={wishlisted}
              className={cn(
                "focusable flex h-[52px] w-[52px] items-center justify-center rounded-full border transition-all duration-300",
                wishlisted
                  ? "border-gold bg-gold-soft/40 text-gold-bright"
                  : "border-ink/15 text-ink/70 hover:border-gold hover:text-gold-deep"
              )}
            >
              <Heart
                className={cn("h-5 w-5", wishlisted && "fill-gold-bright")}
              />
            </motion.button>
          </div>

          <p className="pb-1 text-center text-[11px] text-muted-foreground">
            ¿Dudas? Asesoría personalizada con nosotros · Con cita previa
          </p>
        </div>
      </div>
    </>
  );
}

/* Quantity stepper used in cart */
export function QtyStepper({
  qty,
  onDec,
  onInc,
}: {
  qty: number;
  onDec: () => void;
  onInc: () => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-full border border-ink/12 bg-white px-1 py-1">
      <button
        onClick={onDec}
        aria-label="Quitar uno"
        className="focusable flex h-6 w-6 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-pearl hover:text-ink"
      >
        <Minus className="h-3 w-3" />
      </button>
      <span className="w-6 text-center font-mono text-[12px] font-semibold text-ink">
        {qty}
      </span>
      <button
        onClick={onInc}
        aria-label="Agregar uno"
        className="focusable flex h-6 w-6 items-center justify-center rounded-full text-ink/60 transition-colors hover:bg-pearl hover:text-ink"
      >
        <Plus className="h-3 w-3" />
      </button>
    </div>
  );
}
