"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  BadgeCheck,
  ChevronDown,
  Clock,
  Heart,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  ThumbsUp,
  Wand2,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { trackEvent } from "@/lib/analytics-client";
import {
  FAMILY_LABEL,
  TYPE_LABEL,
  formatMXN,
  type CatalogProductDetail,
  type CatalogReview,
} from "@/lib/types";
import { FAMILY_ICON, TYPE_ICON } from "./meta";
import { ProductCard } from "./product-card";
import { useSettings } from "./settings-provider";
import { sizeImageFor } from "@/lib/settings";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

type MeUser = { id: string; name: string; email: string } | null;

export function ProductDetailView({
  detail: initial,
}: {
  detail: CatalogProductDetail;
}) {
  const [detail, setDetail] = useState(initial);
  const [activeImage, setActiveImage] = useState(
    initial.images.find((i) => i.isPrimary)?.id ?? initial.images[0]?.id ?? ""
  );
  const defaultVariant =
    detail.variants.find((v) => v.isDefault) ?? detail.variants[0];
  const [variantId, setVariantId] = useState(defaultVariant?.id ?? "");
  const [qty, setQty] = useState(1);
  const [notesOpen, setNotesOpen] = useState(true);
  const [descOpen, setDescOpen] = useState(true);

  const addToCart = useStore((s) => s.addToCart);
  const toggleWishlist = useStore((s) => s.toggleWishlist);
  const settings = useSettings();

  /* GA4 Enhanced Ecommerce — view_item al abrir la ficha (1 por montaje).
   * value con el precio de la variante por defecto. */
  useEffect(() => {
    const dv = initial.variants.find((v) => v.isDefault) ?? initial.variants[0];
    trackEvent("view_item", {
      product_id: initial.id,
      slug: initial.slug,
      name: initial.name,
      family: initial.family,
      format: initial.format,
      size_ml: dv?.sizeMl ?? 0,
      price: dv?.price ?? 0,
      value: dv?.price ?? 0,
      qty: 1,
    });
  }, [initial.id]);

  const variant =
    detail.variants.find((v) => v.id === variantId) ?? defaultVariant;

  /* IMAGEN PRINCIPAL LIGADA AL FORMATO (ml): al cambiar de tamaño la
   * vista principal pasa al formato elegido (misma fuente que el modal:
   * sizeImageFor). `activeImage === ""` = vista formato; cualquier otro
   * valor es el id de una foto de la galería. */
  const formatImage = sizeImageFor(settings, variant?.sizeMl ?? 0);
  const galleryImage =
    detail.images.find((i) => i.id === activeImage) ?? null;
  const formatView = !galleryImage;
  const activeImageSrc = formatView ? formatImage : galleryImage.url;
  const activeImageAlt = formatView
    ? `${detail.name} — formato ${variant?.sizeMl ?? ""} ml`
    : galleryImage.alt ||
      `${detail.name} — vista ${galleryImage.sortOrder + 1}`;
  /* key por vista: remonta y reproduce el fundido CSS (fu-img-swap). */
  const activeImageKey = formatView
    ? `formato-${variant?.sizeMl ?? 0}`
    : galleryImage.id;

  const off =
    variant?.oldPrice && variant.oldPrice > variant.price
      ? Math.round((1 - variant.price / variant.oldPrice) * 100)
      : 0;
  const FamilyIcon = FAMILY_ICON[detail.family];
  const TypeIcon = TYPE_ICON[detail.format];
  const asUiProduct = useMemo(
    () => ({
      id: detail.id,
      slug: detail.slug,
      name: detail.name,
      subtitle: detail.subtitle,
      category: "MUJER" as const,
      family: detail.family,
      type: detail.format,
      description: detail.description,
      notesTop: detail.notes.salida.join(" · "),
      notesHeart: detail.notes.corazon.join(" · "),
      notesBase: detail.notes.fondo.join(" · "),
      duration: detail.duration,
      projection: detail.projection,
      sizes: detail.variants.map((v) => ({
        ml: v.sizeMl,
        label: `${v.sizeMl} ml`,
        price: v.price,
        stock: v.stock,
        variantId: v.id,
      })),
      price: variant?.price ?? 0,
      comparePrice: variant?.oldPrice ?? null,
      isNew: detail.isNew,
      featured: detail.isFeatured,
      active: detail.isActive,
      rating: detail.rating,
      reviews: detail.reviewCount,
      image: (detail.images.find((i) => i.isPrimary) ?? detail.images[0])?.url ?? "",
    }),
    [detail, variant]
  );

  const add = () => {
    if (!variant) return;
    if (variant.stock <= 0) {
      toast.error("Sin disponibilidad — elige otro tamaño");
      return;
    }
    const size = {
      ml: variant.sizeMl,
      label: `${variant.sizeMl} ml`,
      price: variant.price,
      stock: variant.stock,
      variantId: variant.id,
    };
    addToCart(asUiProduct, size, qty);
    toast.success(`${detail.name} · ${variant.sizeMl} ml añadido`, {
      description: "Pieza por encargo — lista en ~2 semanas",
    });
  };

  return (
    <div className="min-h-screen bg-pearl pb-20 pt-[68px]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Breadcrumbs — entrada CSS, sin esperar hidratación */}
        <nav
          aria-label="Ruta de navegación"
          className="fu-reveal flex flex-wrap items-center gap-2 py-6 text-[12px] text-muted-foreground"
        >
          {detail.breadcrumbs.map((b, i) => (
            <span key={`${b.name}-${i}`} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden>/</span>}
              {b.href ? (
                <Link href={b.href} className="transition-colors hover:text-gold-deep">
                  {b.name}
                </Link>
              ) : (
                <span className="font-medium text-ink">{b.name}</span>
              )}
            </span>
          ))}
        </nav>

        <div className="grid gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          {/* ---------- Galería ---------- */}
          <div className="fu-reveal">
            <div className="relative aspect-square overflow-hidden rounded-[2rem] border border-ink/8 bg-gradient-to-b from-white to-pearl-deep/70 shadow-[0_30px_70px_-40px_rgba(42,31,38,0.4)]">
              <div
                key={activeImageKey}
                className="fu-img-swap absolute inset-0"
              >
                <Image
                  src={activeImageSrc}
                  alt={activeImageAlt}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 560px"
                  className="object-contain p-8 mix-blend-multiply"
                />
              </div>
              <div className="absolute left-4 top-4 flex flex-col items-start gap-2">
                {detail.isNew && (
                  <span className="rounded-full bg-gold-gradient px-3 py-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-ink shadow-sm">
                    Nuevo
                  </span>
                )}
                {off > 0 && (
                  <span className="rounded-full bg-ink px-3 py-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-gold-soft shadow-sm">
                    −{off}%
                  </span>
                )}
                {detail.collections.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-full border border-gold/40 bg-white/90 px-3 py-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-gold-deep shadow-sm"
                  >
                    {c.name}
                  </span>
                ))}
              </div>
            </div>

            {/* Thumbnails — siempre incluye el FORMATO (ml) seleccionado:
             * cambiar de tamaño marca la miniatura de formato y la imagen
             * principal se funde hacia ese formato (feedback visual). */}
            <div className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-5">
              <button
                onClick={() => setActiveImage("")}
                aria-label={`Ver formato ${variant?.sizeMl ?? ""} ml`}
                aria-pressed={formatView}
                className={cn(
                  "focusable relative aspect-square overflow-hidden rounded-2xl border-2 bg-white transition-all duration-300",
                  formatView
                    ? "border-gold shadow-[0_10px_24px_-10px_rgba(184,153,104,0.7)]"
                    : "border-ink/8 hover:border-gold/50"
                )}
              >
                <Image
                  src={formatImage}
                  alt={`Formato ${variant?.sizeMl ?? ""} ml`}
                  fill
                  sizes="120px"
                  className="object-contain p-2 mix-blend-multiply"
                />
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-ink/85 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.12em] text-pearl">
                  {variant?.sizeMl ?? ""} ml
                </span>
              </button>
              {detail.images.map((img) => (
                <button
                  key={img.id}
                  onClick={() => setActiveImage(img.id)}
                  aria-label={`Ver imagen: ${img.alt || "vista " + (img.sortOrder + 1)}`}
                  aria-pressed={img.id === activeImage}
                  className={cn(
                    "focusable relative aspect-square overflow-hidden rounded-2xl border-2 bg-white transition-all duration-300",
                    img.id === activeImage
                      ? "border-gold shadow-[0_10px_24px_-10px_rgba(184,153,104,0.7)]"
                      : "border-ink/8 hover:border-gold/50"
                  )}
                >
                  <Image
                    src={img.url}
                    alt={img.alt || "miniatura"}
                    fill
                    sizes="120px"
                    className="object-contain p-2 mix-blend-multiply"
                  />
                  {img.isPrimary && (
                    <span className="absolute right-1.5 top-1.5 rounded-full bg-gold-gradient p-1">
                      <BadgeCheck className="h-3 w-3 text-ink" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* ---------- Ficha ---------- */}
          <div className="fu-reveal fu-reveal-d1">
            <p className="kicker text-[9px] text-gold-deep">
              {detail.brand} · {TYPE_LABEL[detail.format] ?? detail.format}
            </p>
            <h1 className="mt-2 font-serif text-5xl font-semibold leading-tight text-ink">
              {detail.name}
            </h1>
            <p className="mt-2 font-serif text-lg italic text-gold-deep">
              {detail.subtitle}
            </p>

            {/* Valoración */}
            <a
              href="#resenas"
              className="mt-3 inline-flex items-center gap-2 text-[12.5px] text-muted-foreground transition-colors hover:text-gold-deep"
            >
              <Stars value={detail.rating} />
              <span className="font-medium text-ink">{detail.rating || "—"}</span>
              <span className="underline underline-offset-4">
                {detail.reviewCount}{" "}
                {detail.reviewCount === 1 ? "reseña" : "reseñas"}
              </span>
            </a>

            {/* Precio — moneda explícita MXN (solicitud cliente) */}
            <div className="mt-5 flex flex-wrap items-baseline gap-3">
              <p className="font-serif text-4xl font-semibold text-ink">
                {formatMXN(variant?.price ?? 0)}{" "}
                <span className="text-[15px] font-normal tracking-wide text-muted-foreground">MXN</span>
              </p>
              {off > 0 && variant?.oldPrice && (
                <p className="text-[15px] text-muted-foreground line-through">
                  {formatMXN(variant.oldPrice)}
                </p>
              )}
              <span className="text-[12px] text-muted-foreground">
                impuestos incluidos · entrega personal
              </span>
            </div>

            {/* Términos de pago F&U: anticipo 50% + saldo contra entrega */}
            <p className="mt-3 flex max-w-md items-start gap-2 rounded-xl border border-gold/25 bg-gold-soft/20 px-3.5 py-2.5 text-[12px] leading-relaxed text-ink">
              <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" aria-hidden />
              <span>
                Se aparta con el <strong>50% de anticipo</strong>; el resto se
                paga <strong>contra entrega</strong>.
              </span>
            </p>

            {/* Selector de variantes */}
            <div className="mt-6">
              <p className="kicker mb-2.5 text-[9px] text-muted-foreground">
                Tamaño
              </p>
              <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Tamaño de botella">
                {detail.variants.map((v) => {
                  const selected = v.id === variant?.id;
                  const agotado = v.stock <= 0;
                  return (
                    <button
                      key={v.id}
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setVariantId(v.id);
                        setQty(1);
                        /* La imagen principal pasa al formato (ml) elegido,
                         * igual que en el modal de producto. */
                        setActiveImage("");
                      }}
                      className={cn(
                        "focusable relative flex min-w-[112px] flex-col items-start rounded-2xl border px-4 py-3 text-left transition-all duration-300",
                        selected
                          ? "border-gold bg-gold-soft/30 shadow-[0_12px_26px_-14px_rgba(184,153,104,0.8)]"
                          : "border-ink/12 bg-white hover:border-gold/50",
                        agotado && "opacity-55"
                      )}
                    >
                      <span className="text-[14px] font-semibold text-ink">
                        {v.sizeMl} ml
                      </span>
                      <span className="text-[12.5px] text-gold-deep">
                        {formatMXN(v.price)}
                      </span>
                      <span
                        className={cn(
                          "mt-1 text-[10px] font-medium",
                          agotado
                            ? "text-destructive"
                            : v.stock < 5
                              ? "text-gold-deep"
                              : "text-success"
                        )}
                      >
                        {agotado
                          ? "Agotado"
                          : v.stock < 5
                            ? `Últimas ${v.stock} uds`
                            : `${v.stock} disponibles`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cantidad + añadir */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <div className="flex h-[52px] items-center rounded-full border border-ink/15 bg-white">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Quitar una unidad"
                  className="focusable flex h-full w-11 items-center justify-center rounded-l-full text-ink/70 hover:text-ink"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span
                  aria-live="polite"
                  className="w-8 text-center font-mono text-[14px] font-semibold text-ink"
                >
                  {qty}
                </span>
                <button
                  onClick={() => setQty((q) => Math.min(9, q + 1))}
                  aria-label="Añadir una unidad"
                  className="focusable flex h-full w-11 items-center justify-center rounded-r-full text-ink/70 hover:text-ink"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <button
                onClick={add}
                disabled={!variant || variant.stock <= 0}
                className="focusable bg-gold-gradient flex h-[52px] flex-1 items-center justify-center gap-2.5 rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
              >
                <ShoppingBag className="h-4.5 w-4.5" />
                {variant && variant.stock <= 0 ? "Agotado — consulta disponibilidad" : "Añadir a tu selección"}
              </button>
              <button
                onClick={() => {
                  toggleWishlist(asUiProduct);
                  toast("Wishlist actualizada", { icon: "💛" });
                }}
                aria-label="Añadir a wishlist"
                className="focusable flex h-[52px] w-[52px] items-center justify-center rounded-full border border-ink/15 bg-white text-ink/70 transition-colors hover:border-gold hover:text-gold-deep"
              >
                <Heart className="h-5 w-5" />
              </button>
            </div>

            {/* Perks */}
            <div className="mt-5 grid gap-2.5 text-[12px] text-ink/75">
              <p className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-gold-deep" />
                Por encargo: lista en ~2 semanas · se reserva con anticipo del
                50%, el resto se paga al entregar · sin envíos
              </p>
              <p className="flex items-center gap-2">
                <Wand2 className="h-4 w-4 text-gold-deep" />
                Duración {detail.duration} · proyección {detail.projection}
              </p>
            </div>

            {/* Descripción */}
            <section className="mt-8 overflow-hidden rounded-2xl border border-ink/8 bg-white/85">
              <button
                onClick={() => setDescOpen((v) => !v)}
                aria-expanded={descOpen}
                className="focusable flex w-full items-center justify-between px-5 py-4 text-left"
              >
                <span className="kicker text-[9px] text-muted-foreground">
                  Descripción
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 text-muted-foreground transition-transform duration-300",
                    descOpen && "rotate-180"
                  )}
                />
              </button>
              <AnimatePresence initial={false}>
                {descOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.35, ease: EASE }}
                    className="overflow-hidden"
                  >
                    <p className="px-5 pb-5 text-[13.5px] leading-relaxed text-ink/80">
                      {detail.description}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* Pirámide olfativa */}
            <section className="mt-4 overflow-hidden rounded-2xl border border-ink/8 bg-white/85">
              <button
                onClick={() => setNotesOpen((v) => !v)}
                aria-expanded={notesOpen}
                className="focusable flex w-full items-center justify-between px-5 py-4 text-left"
              >
                <span className="kicker text-[9px] text-muted-foreground">
                  Pirámide olfativa
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 text-muted-foreground transition-transform duration-300",
                    notesOpen && "rotate-180"
                  )}
                />
              </button>
              <AnimatePresence initial={false}>
                {notesOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.35, ease: EASE }}
                    className="overflow-hidden"
                  >
                    <div className="grid gap-4 px-5 pb-5 sm:grid-cols-3">
                      <NotesColumn
                        title="Salida"
                        hint="primeros minutos"
                        notes={detail.notes.salida}
                      />
                      <NotesColumn
                        title="Corazón"
                        hint="el carácter"
                        notes={detail.notes.corazon}
                      />
                      <NotesColumn
                        title="Fondo"
                        hint="la estela"
                        notes={detail.notes.fondo}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* Familia + formato */}
            <div className="mt-5 flex flex-wrap gap-2">
              {FamilyIcon && (
                <Link
                  href={detail.breadcrumbs[1]?.href ?? "/"}
                  className="focusable flex items-center gap-1.5 rounded-full border border-ink/10 bg-pearl px-3 py-1.5 text-[11.5px] font-medium text-ink/70 transition-colors hover:border-gold hover:text-gold-deep"
                >
                  <FamilyIcon className="h-3.5 w-3.5 text-gold-deep" />
                  {FAMILY_LABEL[detail.family] ?? detail.family}
                </Link>
              )}
              {TypeIcon && (
                <span className="flex items-center gap-1.5 rounded-full border border-ink/10 bg-pearl px-3 py-1.5 text-[11.5px] font-medium text-ink/70">
                  <TypeIcon className="h-3.5 w-3.5 text-gold-deep" />
                  {TYPE_LABEL[detail.format] ?? detail.format}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ---------- Reseñas ---------- */}
        <ReviewsSection
          slug={detail.slug}
          reviews={detail.reviews}
          rating={detail.rating}
          onChange={(reviews) =>
            setDetail((d) => ({
              ...d,
              reviews,
              reviewCount: reviews.length,
              rating:
                reviews.length > 0
                  ? Math.round(
                      (reviews.reduce((a, r) => a + r.rating, 0) /
                        reviews.length) *
                        10
                    ) / 10
                  : 0,
            }))
          }
        />

        {/* ---------- Recomendaciones ---------- */}
        {detail.related.length > 0 && (
          <section className="mt-16">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gold-gradient text-ink">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-serif text-3xl font-semibold text-ink">
                  También te puede gustar
                </h2>
                <p className="text-[12.5px] text-muted-foreground">
                  Más piezas de la familia {FAMILY_LABEL[detail.family]?.toLowerCase() ?? detail.family}.
                </p>
              </div>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
              {detail.related.map((p, i) => (
                <ProductCard key={p.id} product={p} index={i} compact />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/* ---------- Subcomponentes ---------- */

function NotesColumn({
  title,
  hint,
  notes,
}: {
  title: string;
  hint: string;
  notes: string[];
}) {
  return (
    <div className="rounded-2xl border border-ink/8 bg-pearl-deep/40 p-4">
      <p className="text-[12.5px] font-semibold text-ink">{title}</p>
      <p className="text-[10px] italic text-muted-foreground">{hint}</p>
      <ul className="mt-2.5 space-y-1.5">
        {notes.map((n) => (
          <li key={n} className="flex items-center gap-1.5 text-[12px] text-ink/75">
            <span className="h-1 w-1 rounded-full bg-gold-deep" />
            {n}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stars({ value, size = "sm" }: { value: number; size?: "sm" | "md" }) {
  const cls = size === "sm" ? "h-3.5 w-3.5" : "h-5 w-5";
  return (
    <span className="flex items-center gap-0.5" aria-label={`${value} de 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(
            cls,
            i <= Math.round(value)
              ? "fill-gold-bright text-gold-bright"
              : "text-ink/25"
          )}
        />
      ))}
    </span>
  );
}

/* ---------- Reseñas ---------- */

function ReviewsSection({
  slug,
  reviews,
  rating,
  onChange,
}: {
  slug: string;
  reviews: CatalogReview[];
  rating: number;
  onChange: (reviews: CatalogReview[]) => void;
}) {
  const [me, setMe] = useState<MeUser>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [stars, setStars] = useState(5);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [helpfulIds, setHelpfulIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setMe(d.user ?? null))
      .catch(() => {});
  }, []);

  const submit = async () => {
    setError("");
    setSending(true);
    try {
      const res = await fetch(`/api/catalog/${slug}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: stars, title: title.trim(), body: body.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      onChange([json.review, ...reviews]);
      setFormOpen(false);
      setTitle("");
      setBody("");
      toast.success("Reseña publicada", {
        description: json.review.isVerified
          ? "Con badge de compra verificada 💫"
          : "Gracias por compartir tu experiencia",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al publicar");
    } finally {
      setSending(false);
    }
  };

  const markHelpful = async (id: string) => {
    if (helpfulIds.has(id)) return;
    setHelpfulIds((s) => new Set(s).add(id));
    try {
      const res = await fetch(`/api/reviews/${id}/helpful`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const json = await res.json();
      if (json.ok) {
        onChange(
          reviews.map((r) =>
            r.id === id ? { ...r, helpfulCount: json.helpfulCount } : r
          )
        );
      }
    } catch {
      /* silencioso */
    }
  };

  return (
    <section id="resenas" className="mt-16 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="rounded-3xl border border-ink/8 bg-white/85 px-6 py-4 text-center shadow-sm">
            <p className="font-serif text-3xl font-semibold text-ink">
              {rating || "—"}
            </p>
            <Stars value={rating} />
            <p className="mt-1 text-[10px] text-muted-foreground">
              {reviewCountLabel(reviews.length)}
            </p>
          </div>
          <div>
            <h2 className="font-serif text-3xl font-semibold text-ink">
              Reseñas verificadas
            </h2>
            <p className="text-[12.5px] text-muted-foreground">
              El badge <BadgeCheck className="inline h-3.5 w-3.5 text-success" /> confirma compra del producto en F&U.
            </p>
          </div>
        </div>
        {me ? (
          !formOpen && (
            <button
              onClick={() => setFormOpen(true)}
              className="focusable inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-[13px] font-semibold text-pearl transition-opacity hover:opacity-85"
            >
              <Star className="h-4 w-4" /> Escribir reseña
            </button>
          )
        ) : (
          <p className="text-[12px] text-muted-foreground">
            <Link href="/cuenta" className="text-gold-deep underline underline-offset-4">
              Inicia sesión
            </Link>{" "}
            para escribir una reseña
          </p>
        )}
      </div>

      {/* Formulario */}
      <AnimatePresence>
        {formOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="overflow-hidden"
          >
            <div className="mt-5 rounded-2xl border border-gold/35 bg-gold-soft/15 p-5">
              <p className="kicker text-[9px] text-gold-deep">
                Tu reseña · {me?.name}
              </p>
              <div className="mt-3 flex items-center gap-1.5" role="radiogroup" aria-label="Puntuación">
                {[1, 2, 3, 4, 5].map((i) => (
                  <button
                    key={i}
                    role="radio"
                    aria-checked={stars === i}
                    onClick={() => setStars(i)}
                    aria-label={`${i} ${i === 1 ? "estrella" : "estrellas"}`}
                    className="focusable rounded-full p-1 transition-transform hover:scale-110"
                  >
                    <Star
                      className={cn(
                        "h-6 w-6 transition-colors",
                        i <= stars ? "fill-gold-bright text-gold-bright" : "text-ink/25"
                      )}
                    />
                  </button>
                ))}
              </div>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Título (opcional)"
                aria-label="Título de la reseña"
                className="focusable mt-3 h-11 w-full rounded-full border border-ink/15 bg-white px-4 text-[13px] text-ink placeholder:text-muted-foreground/70 focus:border-gold"
              />
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={3}
                placeholder="¿Cómo es tu experiencia con esta fragancia? (mínimo 10 caracteres)"
                aria-label="Cuerpo de la reseña"
                className="focusable fu-scroll mt-2.5 w-full rounded-2xl border border-ink/15 bg-white px-4 py-3 text-[13px] text-ink placeholder:text-muted-foreground/70 focus:border-gold"
              />
              {error && (
                <p className="mt-2 text-[12px] font-medium text-destructive">{error}</p>
              )}
              <div className="mt-3 flex items-center justify-end gap-2">
                <button
                  onClick={() => setFormOpen(false)}
                  className="focusable h-11 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink hover:border-ink/40"
                >
                  Cancelar
                </button>
                <button
                  onClick={submit}
                  disabled={sending || body.trim().length < 10}
                  className="focusable bg-gold-gradient inline-flex h-11 items-center gap-2 rounded-full px-6 text-[12.5px] font-semibold text-ink disabled:opacity-60"
                >
                  {sending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Publicar reseña
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lista */}
      <div className="fu-scroll mt-6 max-h-[560px] space-y-3.5 overflow-y-auto pr-1">
        {reviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gold/40 bg-white/60 py-10 text-center">
            <p className="text-[13px] text-muted-foreground">
              Aún no hay reseñas — sé la primera en opinar.
            </p>
            <button
              onClick={() => setFormOpen(true)}
              className="focusable mt-3 inline-flex h-10 items-center rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink transition-colors hover:border-gold"
            >
              Escribir una reseña
            </button>
          </div>
        ) : (
          reviews.map((r) => (
            <article
              key={r.id}
              className="rounded-2xl border border-ink/8 bg-white/85 p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gold-soft/60 font-serif text-[13px] font-semibold text-ink">
                    {r.authorName.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                      {r.authorName}
                      {r.isVerified && (
                        <span className="flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[9px] font-semibold text-success">
                          <BadgeCheck className="h-3 w-3" />
                          Compra verificada
                        </span>
                      )}
                    </p>
                    <p className="text-[10.5px] text-muted-foreground">
                      {new Date(r.createdAt).toLocaleDateString("es-MX", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                </div>
                <Stars value={r.rating} />
              </div>
              {r.title && (
                <p className="mt-2.5 text-[13px] font-semibold text-ink">{r.title}</p>
              )}
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink/75">{r.body}</p>
              <button
                onClick={() => markHelpful(r.id)}
                disabled={helpfulIds.has(r.id)}
                className={cn(
                  "focusable mt-2.5 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors",
                  helpfulIds.has(r.id)
                    ? "border-gold bg-gold-soft/30 text-gold-deep"
                    : "border-ink/12 bg-white text-ink/70 hover:border-gold hover:text-gold-deep"
                )}
              >
                <ThumbsUp className="h-3 w-3" />
                Me sirve ({r.helpfulCount})
              </button>
            </article>
          ))
        )}
      </div>
    </section>
  );
}

function reviewCountLabel(n: number): string {
  return n === 1 ? "1 reseña" : `${n} reseñas`;
}
