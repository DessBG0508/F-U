import type { ProductCategory } from "./types";

export type ThemeKey = ProductCategory | "NOVEDADES";

export type SiblingLink = {
  key: ThemeKey;
  label: string;
  href: string;
  caption: string;
  dot: string;
};

export type CategoryTheme = {
  key: ThemeKey;
  href: string;
  label: string;
  caption: string;
  dot: string;
  tagline: string;
  description: string;
  image: string;
  /* Page + banner */
  pageBg: string;
  bannerGlowA: string;
  bannerGlowB: string;
  titleClass: string;
  kickerClass: string;
  /* Controls */
  ctaClass: string;
  chipActive: string;
  chipHover: string;
  accentText: string;
  cardHover: string;
  filterBarClass: string;
  /* Navbar active pill */
  navActiveClass: string;
};

export const THEMES: Record<ThemeKey, CategoryTheme> = {
  MUJER: {
    key: "MUJER",
    href: "/mujer",
    label: "Mujer",
    caption: "Fragancias que dejan huella",
    dot: "#b89968",
    tagline: "El universo que enamora",
    description:
      "Fragancias que dejan rastro de ámbar, vainilla y luz. Piezas ceremoniales para quienes entran y no se olvidan — reservadas por encargo y entregadas de forma personal.",
    image: "/products/aurelia.jpg",
    pageBg:
      "bg-gradient-to-b from-gold-soft/45 via-pearl to-pearl fu-grain",
    bannerGlowA: "bg-gold-bright/30",
    bannerGlowB: "bg-gold-soft/60",
    titleClass: "text-gold-gradient",
    kickerClass: "text-gold-deep",
    ctaClass:
      "bg-gold-gradient shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)]",
    chipActive: "border-transparent bg-gold-gradient text-ink shadow-[0_10px_24px_-10px_rgba(184,153,104,0.8)]",
    chipHover: "hover:border-gold hover:text-gold-deep",
    accentText: "text-gold-deep",
    cardHover: "hover:border-gold/50",
    filterBarClass: "border-gold/25 bg-white/70",
    navActiveClass:
      "bg-gold-gradient text-ink shadow-[0_8px_22px_-8px_rgba(184,153,104,0.75)]",
  },
  HOMBRE: {
    key: "HOMBRE",
    href: "/hombre",
    label: "Hombre",
    caption: "Carácter y elegancia fría",
    dot: "#8b8b8b",
    tagline: "El universo de carácter",
    description:
      "Acero ahumado, cuero frío y minerales pulidos. Fragancias de carácter — precisas, elegantemente frías, disponibles por encargo con entrega personal.",
    image: "/products/silver-999.jpg",
    pageBg:
      "bg-gradient-to-b from-silver-soft/80 via-white to-pearl fu-grain",
    bannerGlowA: "bg-silver/45",
    bannerGlowB: "bg-silver-soft/80",
    titleClass: "text-silver-gradient",
    kickerClass: "text-silver-deep",
    ctaClass:
      "bg-silver-gradient text-ink shadow-[0_16px_36px_-14px_rgba(94,94,94,0.6)]",
    chipActive: "border-transparent bg-silver-gradient text-ink shadow-[0_10px_24px_-10px_rgba(94,94,94,0.7)]",
    chipHover: "hover:border-silver-deep/60 hover:text-silver-deep",
    accentText: "text-silver-deep",
    cardHover: "hover:border-silver-deep/40",
    filterBarClass: "border-silver-deep/20 bg-white/70",
    navActiveClass:
      "bg-silver-gradient text-ink shadow-[0_8px_22px_-8px_rgba(94,94,94,0.65)]",
  },
  UNISEX: {
    key: "UNISEX",
    href: "/unisex",
    label: "Unisex",
    caption: "Sin género, sin reglas",
    dot: "#2563eb",
    tagline: "El universo sin etiquetas",
    description:
      "Acuáticos frescos, minerales luminosos y una estela que cambia contigo. Sin género, sin reglas — solo firma personal.",
    image: "/products/iris-diamond.jpg",
    pageBg:
      "bg-gradient-to-b from-ocean-soft/25 via-white to-pearl fu-grain",
    bannerGlowA: "bg-ocean-bright/25",
    bannerGlowB: "bg-ocean-holo/30",
    titleClass: "text-ocean-gradient",
    kickerClass: "text-ocean",
    ctaClass:
      "bg-ocean-gradient text-pearl shadow-[0_16px_36px_-14px_rgba(30,58,138,0.65)]",
    chipActive: "border-transparent bg-ocean-gradient text-pearl shadow-[0_10px_24px_-10px_rgba(30,58,138,0.7)]",
    chipHover: "hover:border-ocean-bright hover:text-ocean",
    accentText: "text-ocean",
    cardHover: "hover:border-ocean-bright/40",
    filterBarClass: "border-ocean-bright/25 bg-white/70",
    navActiveClass:
      "bg-ocean-gradient text-pearl shadow-[0_8px_22px_-8px_rgba(30,58,138,0.65)]",
  },
  KIT: {
    key: "KIT",
    href: "/kits",
    label: "Kits",
    caption: "Descuentos & sets",
    dot: "#e8c5c0",
    tagline: "Kits & descuentos",
    description:
      "Selecciones curadas por F&U en estuches de regalo — y las ofertas del mes con piezas limitadas mientras dure el lote.",
    image: "/products/kit-signature.jpg",
    pageBg:
      "bg-gradient-to-b from-blush/45 via-white to-pearl fu-grain",
    bannerGlowA: "bg-blush/60",
    bannerGlowB: "bg-gold-soft/50",
    titleClass: "text-blush-gradient",
    kickerClass: "text-gold-deep",
    ctaClass:
      "bg-blush-gradient text-ink shadow-[0_16px_36px_-14px_rgba(232,197,192,0.8)]",
    chipActive: "border-transparent bg-blush-gradient text-ink shadow-[0_10px_24px_-10px_rgba(232,197,192,0.9)]",
    chipHover: "hover:border-blush hover:text-gold-deep",
    accentText: "text-gold-deep",
    cardHover: "hover:border-blush/70",
    filterBarClass: "border-blush/60 bg-white/70",
    navActiveClass:
      "bg-blush-gradient text-ink shadow-[0_8px_22px_-8px_rgba(232,197,192,0.9)]",
  },
  NOVEDADES: {
    key: "NOVEDADES",
    href: "/novedades",
    label: "Novedades",
    caption: "Recién llegadas",
    dot: "#d4af37",
    tagline: "Lo último de la selección",
    description:
      "Las fragancias más recientes de la selección F&U: primeras llegadas de temporada, disponibles por encargo antes que nadie.",
    image: "/products/mystique-or.jpg",
    pageBg:
      "bg-gradient-to-b from-gold-soft/30 via-pearl to-white fu-grain",
    bannerGlowA: "bg-gold-bright/25",
    bannerGlowB: "bg-blush/40",
    titleClass: "text-gold-gradient",
    kickerClass: "text-gold-deep",
    ctaClass:
      "bg-gold-gradient shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)]",
    chipActive: "border-transparent bg-ink text-pearl shadow-[0_10px_24px_-10px_rgba(42,31,38,0.7)]",
    chipHover: "hover:border-gold hover:text-gold-deep",
    accentText: "text-gold-deep",
    cardHover: "hover:border-gold/50",
    filterBarClass: "border-gold/25 bg-white/70",
    navActiveClass:
      "bg-ink text-gold-soft shadow-[0_8px_22px_-8px_rgba(42,31,38,0.6)]",
  },
};

export const THEME_ORDER: ThemeKey[] = [
  "MUJER",
  "HOMBRE",
  "UNISEX",
  "KIT",
  "NOVEDADES",
];

/**
 * Color automático del emblema F&U por categoría: el logo es una máscara
 * CSS y este degradado es su fondo — una sola imagen, paleta distinta
 * para cada colección (misma clase usada en tarjetas, navbar y footer).
 */
export const CATEGORY_LOGO_BG: Record<ThemeKey, string> = {
  MUJER: "bg-gold-gradient",
  HOMBRE: "bg-silver-gradient",
  UNISEX: "bg-ocean-gradient",
  KIT: "bg-blush-gradient",
  NOVEDADES: "bg-gold-gradient",
};
