/**
 * Sistema de configuración editable del sitio F&U Perfumes (CMS).
 *
 * TODO el contenido editable vive en la tabla `site_settings` key-value:
 *   key (único) · value (JSON) · type · group · updated_by · updated_at
 *
 *  - type: string | url | email | phone | image | rich_text | boolean | json
 *  - group: general | social | contact | payment | hero | homepage |
 *           newsletter | seo | legal
 *
 * Este módulo es PURO (sin IO): define el registro de claves (SETTING_DEFS),
 * los tipos de la vista tipada (SiteSettings) y las conversiones
 *   fila legacy (blob) → raw KV → vista tipada → raw KV
 * El acceso a datos con caché en memoria vive en settings-store.ts.
 */

/* =====================================================================
 * TIPOS DE LA VISTA TIPADA
 * ===================================================================== */

export type PaymentMethodInfo = {
  id: string;
  label: string;
  hint: string;
  active: boolean;
};

export type HeroStats = { n: string; l: string };

/** Un slide del carrusel del hero. `source: "banner"` = programado en la tabla banners. */
export type HeroSlide = {
  id: string;
  badge: string;
  titleTop: string;
  titleHighlight: string;
  titleBottom: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
  image: string;
  stats: HeroStats[];
  /** interno: lo rellena el hero cuando el slide viene de un banner programado */
  source?: "settings" | "banner";
  linkUrl?: string;
  alt?: string;
};

export type HeroSettings = {
  /* Campos legacy del slide único — derivados de slides[0]; se mantienen
     por compatibilidad con componentes y guardados antiguos. */
  badge: string;
  titleTop: string;
  titleHighlight: string;
  titleBottom: string;
  description: string;
  ctaLabel: string;
  image: string;
  stats: HeroStats[];
  /** Carrusel multi-slide editable desde /admin/inicio */
  slides: HeroSlide[];
};

export type ScheduleEntry = { days: string; hours: string };

export type HomeSectionId =
  | "hero"
  | "marquee"
  | "destacados"
  | "categorias"
  | "banner_medio"
  | "indice"
  | "novedades"
  | "ofertas";

export type HomeSectionConfig = { id: HomeSectionId; visible: boolean };

/** Catálogo de secciones del inicio (orden, visibilidad y etiquetas). */
export const HOME_SECTIONS_CATALOG: {
  id: HomeSectionId;
  label: string;
  description: string;
}[] = [
  { id: "hero", label: "Hero", description: "Carrusel de portada con slides" },
  { id: "marquee", label: "Marquesina", description: "Frases deslizantes" },
  { id: "destacados", label: "Destacados", description: "Carrusel de productos destacados" },
  { id: "categorias", label: "Categorías", description: "Mujer · Hombre · Unisex · Kits" },
  { id: "banner_medio", label: "Banner", description: "Banner promocional programado" },
  { id: "indice", label: "Índice de fragancias", description: "Lista editorial con el nombre de cada perfume" },
  { id: "novedades", label: "Novedades", description: "Piezas nuevas de temporada" },
  { id: "ofertas", label: "Ofertas", description: "Fragancias con precio especial" },
];

export type SiteSettings = {
  /** GENERAL — identidad de la tienda */
  general: { storeName: string; tagline: string; logo: string; favicon: string };
  hero: HeroSettings;
  marquee: string[];
  featured: { title: string; sub: string };
  collections: { title: string; sub: string };
  /** HOMEPAGE — orden y visibilidad de secciones del inicio */
  homepage: { sections: HomeSectionConfig[] };
  footer: {
    brandPhrase: string;
    pickupNote: string;
    pickupPlace: string;
    newsletterNote: string;
  };
  social: {
    instagram: string;
    facebook: string;
    tiktok: string;
    twitter: string;
    pinterest: string;
    youtube: string;
    whatsapp: string;
  };
  contact: {
    email: string;
    phone: string;
    whatsapp: string;
    scheduleDays: string;
    scheduleHours: string;
    /** Horarios estructurados (días + horas) — el footer los lista */
    schedules: ScheduleEntry[];
  };
  payments: {
    methods: PaymentMethodInfo[];
    bank: {
      bank: string;
      holder: string;
      account: string;
      clabe: string;
      instructions: string;
    };
  };
  sizeImages: { small: string; medium: string; large: string };
  /** NEWSLETTER */
  newsletter: { invitation: string; confirmEmail: string; frequency: string };
  /** SEO */
  seo: {
    metaTitle: string;
    metaDescription: string;
    ogImage: string;
    twitterCard: string;
  };
  /** LEGAL — fiscal */
  legal: { rfc: string; razonSocial: string; domicilioFiscal: string };
};

/** Banner activo (vista pública, /api/settings → banners). */
export type BannerPublic = {
  id: string;
  position: "hero" | "medium" | "side";
  imageUrl: string;
  linkUrl: string;
  alt: string;
  startDate: string | null;
  endDate: string | null;
  sortOrder: number;
};

/* =====================================================================
 * GRUPOS Y TIPOS DE VALOR (tabla site_settings)
 * ===================================================================== */

export const SETTING_GROUPS = [
  "general",
  "social",
  "contact",
  "payment",
  "hero",
  "homepage",
  "newsletter",
  "seo",
  "legal",
] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

export const SETTING_VALUE_TYPES = [
  "string",
  "url",
  "email",
  "phone",
  "image",
  "rich_text",
  "boolean",
  "json",
] as const;
export type SettingValueType = (typeof SETTING_VALUE_TYPES)[number];

export type SettingDef = {
  key: string;
  type: SettingValueType;
  group: SettingGroup;
  label: string;
  hint?: string;
  defaultValue: unknown;
};

const DEFAULT_HERO_SLIDE: HeroSlide = {
  id: "slide-aureum",
  badge: "Perfumería de lujo · MMXXVI",
  titleTop: "Aromas que",
  titleHighlight: "enamoran.",
  titleBottom: "Detalles que cuentan.",
  description:
    "Cada fragancia original se reserva por encargo y se entrega de forma personal. Elige tu universo y reserva con 2 semanas de anticipación. Sin envíos: entrega personal, como se debe.",
  ctaLabel: "Explorar los universos",
  ctaHref: "#categorias",
  image: "/products/hero-aureum.jpg",
  stats: [
    { n: "17", l: "Fragancias exclusivas" },
    { n: "3", l: "Universos olfativos" },
    { n: "~2", l: "Semanas por encargo" },
  ],
};

/** Registro CANÓNICO de claves editables (site_settings). */
export const SETTING_DEFS: SettingDef[] = [
  /* ---------- GENERAL ---------- */
  { key: "general.store_name", type: "string", group: "general", label: "Nombre de la tienda", defaultValue: "F&U Perfumes" },
  { key: "general.tagline", type: "string", group: "general", label: "Lema de la marca", defaultValue: "Aromas que enamoran. Detalles que cuentan." },
  { key: "general.logo", type: "image", group: "general", label: "Logo", defaultValue: "" },
  { key: "general.favicon", type: "image", group: "general", label: "Favicon", defaultValue: "" },
  { key: "footer.brand", type: "json", group: "general", label: "Textos del footer", defaultValue: {
      brandPhrase: "Aromas que enamoran. Detalles que cuentan.",
      pickupNote: "Recogida con cita · Entrega personal",
      pickupPlace: "SALUD ES BELLEZA · F&U FAN",
      newsletterNote:
        "Lanzamientos, selección limitada y acceso anticipado a las ofertas de F&U, directo en tu correo electrónico.",
    } },
  { key: "product.size_images", type: "json", group: "general", label: "Imágenes por tamaño de botella", defaultValue: {
      small: "/products/bottle-30.png",
      medium: "/products/bottle-50.png",
      large: "/products/bottle-100.png",
    } },

  /* ---------- HERO ---------- */
  { key: "hero.slides", type: "json", group: "hero", label: "Slides del carrusel", defaultValue: [DEFAULT_HERO_SLIDE] },

  /* ---------- HOMEPAGE ---------- */
  { key: "homepage.marquee", type: "json", group: "homepage", label: "Frases de la marquesina", defaultValue: [
      "Reserva por encargo",
      "2 semanas de anticipación",
      "Sin envíos · Entrega personal",
      "Aromas que enamoran",
      "Detalles que cuentan",
      "Selección limitada MMXXVI",
    ] },
  { key: "homepage.sections", type: "json", group: "homepage", label: "Orden y visibilidad de secciones", defaultValue: [
      { id: "hero", visible: true },
      { id: "marquee", visible: true },
      { id: "destacados", visible: true },
      { id: "categorias", visible: true },
      { id: "banner_medio", visible: true },
      { id: "indice", visible: true },
      { id: "novedades", visible: true },
      { id: "ofertas", visible: true },
    ] },
  { key: "homepage.featured", type: "json", group: "homepage", label: "Textos de Destacados", defaultValue: {
      title: "Nueva Colección",
      sub: "Piezas que definen la temporada: orientales ambarados, aceros ahumados y acuáticos luminosos. Desliza para explorar el universo.",
    } },
  { key: "homepage.collections", type: "json", group: "homepage", label: "Textos de Colecciones", defaultValue: {
      title: "Tres universos, una firma",
      sub: "Cada categoría tiene su propio apartado: explora la colección y encuentra tu firma personal.",
    } },

  /* ---------- SOCIAL ---------- */
  { key: "social.instagram", type: "url", group: "social", label: "Instagram", defaultValue: "" },
  { key: "social.facebook", type: "url", group: "social", label: "Facebook", defaultValue: "" },
  { key: "social.tiktok", type: "url", group: "social", label: "TikTok", defaultValue: "" },
  { key: "social.twitter", type: "url", group: "social", label: "Twitter / X", defaultValue: "" },
  { key: "social.pinterest", type: "url", group: "social", label: "Pinterest", defaultValue: "" },
  { key: "social.youtube", type: "url", group: "social", label: "YouTube", defaultValue: "" },

  /* ---------- CONTACT ---------- */
  { key: "contact.email", type: "email", group: "contact", label: "Correo de atención", defaultValue: "atencion@fuperfumes.com" },
  { key: "contact.phone", type: "phone", group: "contact", label: "Teléfono", defaultValue: "800-737-4072" },
  { key: "contact.whatsapp", type: "url", group: "contact", label: "WhatsApp (enlace wa.me)", defaultValue: "" },
  { key: "contact.schedules", type: "json", group: "contact", label: "Horarios (días y horas)", defaultValue: [
      { days: "Lunes a Sábado", hours: "de 9 am a 9 pm" },
    ] },

  /* ---------- PAYMENT ---------- */
  { key: "payment.methods_display", type: "json", group: "payment", label: "Formas de pago visibles", defaultValue: [
      { id: "tarjeta", label: "TARJETA", hint: "Débito o crédito al confirmar", active: true },
      { id: "transferencia", label: "TRANSFERENCIA", hint: "Spei / bancaria", active: true },
      { id: "efectivo", label: "EFECTIVO", hint: "Al recoger con cita", active: true },
    ] },
  { key: "payment.bank_info", type: "json", group: "payment", label: "Datos bancarios (transferencia)", defaultValue: {
      bank: "",
      holder: "",
      account: "",
      clabe: "",
      instructions:
        "Al confirmar tu reserva te compartimos los datos para transferir el anticipo del 50%; el 50% restante se paga al momento de la entrega. Valida tu pago el equipo de F&U.",
    } },

  /* ---------- NEWSLETTER ---------- */
  { key: "newsletter.invitation", type: "rich_text", group: "newsletter", label: "Texto de invitación (footer)", defaultValue: "Lanzamientos, selección limitada y acceso anticipado a las ofertas de F&U, directo en tu correo electrónico." },
  { key: "newsletter.confirm_email", type: "email", group: "newsletter", label: "Correo remitente de confirmación", defaultValue: "hola@fuperfumes.com" },
  { key: "newsletter.frequency", type: "string", group: "newsletter", label: "Frecuencia de envío", defaultValue: "semanal" },

  /* ---------- SEO ---------- */
  { key: "seo.meta_title", type: "string", group: "seo", label: "Meta título", defaultValue: "F&U Perfumes — Aromas que enamoran. Detalles que cuentan." },
  { key: "seo.meta_description", type: "string", group: "seo", label: "Meta descripción", defaultValue: "Perfumería de lujo por encargo. Fragancias originales para ella, para él y unisex en eau de parfum, elixir y body mist. Selección limitada MMXXVI." },
  { key: "seo.og_image", type: "image", group: "seo", label: "Imagen OpenGraph", defaultValue: "" },
  { key: "seo.twitter_card", type: "string", group: "seo", label: "Tarjeta de Twitter", defaultValue: "summary_large_image" },

  /* ---------- LEGAL ---------- */
  { key: "legal.rfc", type: "string", group: "legal", label: "RFC", defaultValue: "" },
  { key: "legal.razon_social", type: "string", group: "legal", label: "Razón social", defaultValue: "" },
  { key: "legal.domicilio_fiscal", type: "string", group: "legal", label: "Domicilio fiscal", defaultValue: "" },
];

export const SETTING_DEFS_BY_KEY: Record<string, SettingDef> = Object.fromEntries(
  SETTING_DEFS.map((d) => [d.key, d])
);

/* =====================================================================
 * DEFAULTS (vista tipada)
 * ===================================================================== */

export const DEFAULT_SETTINGS: SiteSettings = rawToSettings(null);

/** Imagen ilustrativa por capacidad (ml) con fallback por rangos. */
export function sizeImageFor(
  settings: SiteSettings,
  ml: number,
  perSize?: string | null
): string {
  if (perSize) return perSize;
  const { small, medium, large } = settings.sizeImages;
  if (ml <= 35) return small || medium || large;
  if (ml <= 60) return medium || large || small;
  return large || medium || small;
}

/* =====================================================================
 * CONVERSIONES: raw KV ⇄ vista tipada ⇄ blob legacy
 * ===================================================================== */

type AnyRecord = Record<string, unknown>;

/* Declarada como function para que el hoisting permita evaluar
   DEFAULT_SETTINGS (= rawToSettings(null)) al inicializar el módulo. */
function isObj(v: unknown): v is AnyRecord {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : v == null ? fallback : String(v);
}

function strArr(v: unknown, fallback: string[]): string[] {
  return Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean) : fallback;
}

function rawValue(raw: AnyRecord | null, key: string): unknown {
  if (!raw || !(key in raw)) return SETTING_DEFS_BY_KEY[key]?.defaultValue;
  return raw[key];
}

/** HeroSettings legacy (campos planos) derivado del primer slide. */
function heroViewFromSlides(slides: HeroSlide[]): HeroSettings {
  const first = slides[0] ?? DEFAULT_HERO_SLIDE;
  return {
    badge: first.badge,
    titleTop: first.titleTop,
    titleHighlight: first.titleHighlight,
    titleBottom: first.titleBottom,
    description: first.description,
    ctaLabel: first.ctaLabel,
    image: first.image,
    stats: first.stats,
    slides,
  };
}

function parseSlides(v: unknown): HeroSlide[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .map((s, i) => ({
      id: str(s.id, `slide-${i + 1}`) || `slide-${i + 1}`,
      badge: str(s.badge),
      titleTop: str(s.titleTop),
      titleHighlight: str(s.titleHighlight),
      titleBottom: str(s.titleBottom),
      description: str(s.description),
      ctaLabel: str(s.ctaLabel, "Explorar"),
      ctaHref: str(s.ctaHref, "#categorias"),
      image: str(s.image),
      stats: Array.isArray(s.stats)
        ? (s.stats.filter(isObj) as HeroStats[]).map((st) => ({
            n: str(st.n),
            l: str(st.l),
          }))
        : [],
      linkUrl: str(s.linkUrl),
      alt: str(s.alt),
    }));
}

/**
 * Construye la vista tipada a partir del mapa raw { clave → valor }.
 * `null`/undefined → todos los defaults.
 */
export function rawToSettings(
  raw: AnyRecord | null | undefined
): SiteSettings {
  const r: AnyRecord | null = raw && isObj(raw) ? raw : null;

  const slides = parseSlides(rawValue(r, "hero.slides"));
  const heroSlides = slides.length > 0 ? slides : [DEFAULT_HERO_SLIDE];

  const social = {
    instagram: str(rawValue(r, "social.instagram")),
    facebook: str(rawValue(r, "social.facebook")),
    tiktok: str(rawValue(r, "social.tiktok")),
    twitter: str(rawValue(r, "social.twitter")),
    pinterest: str(rawValue(r, "social.pinterest")),
    youtube: str(rawValue(r, "social.youtube")),
    whatsapp: "", // legacy: WhatsApp vive en contact.whatsapp
  };

  const scheduleDays = "Lunes a Sábado";
  const scheduleHours = "de 9 am a 9 pm";
  const schedulesRaw = rawValue(r, "contact.schedules");
  const schedules: ScheduleEntry[] = Array.isArray(schedulesRaw)
    ? (schedulesRaw.filter(isObj) as ScheduleEntry[]).map((s) => ({
        days: str(s.days),
        hours: str(s.hours),
      }))
    : [];
  if (schedules.length === 0) schedules.push({ days: scheduleDays, hours: scheduleHours });

  const footerDef = SETTING_DEFS_BY_KEY["footer.brand"].defaultValue as AnyRecord;
  const footerRaw = isObj(rawValue(r, "footer.brand")) ? (rawValue(r, "footer.brand") as AnyRecord) : {};
  const invitationDefault = SETTING_DEFS_BY_KEY["newsletter.invitation"].defaultValue as string;

  return {
    general: {
      storeName: str(rawValue(r, "general.store_name"), "F&U Perfumes"),
      tagline: str(rawValue(r, "general.tagline"), "Aromas que enamoran. Detalles que cuentan."),
      logo: str(rawValue(r, "general.logo")),
      favicon: str(rawValue(r, "general.favicon")),
    },
    hero: heroViewFromSlides(heroSlides),
    marquee: strArr(rawValue(r, "homepage.marquee"), [
      "Reserva por encargo",
      "2 semanas de anticipación",
      "Sin envíos · Entrega personal",
      "Aromas que enamoran",
      "Detalles que cuentan",
      "Selección limitada MMXXVI",
    ]),
    featured: {
      title: "Nueva Colección",
      sub: "Piezas que definen la temporada: orientales ambarados, aceros ahumados y acuáticos luminosos. Desliza para explorar el universo.",
      ...(isObj(rawValue(r, "homepage.featured"))
        ? (rawValue(r, "homepage.featured") as AnyRecord)
        : {}),
    } as SiteSettings["featured"],
    collections: {
      title: "Tres universos, una firma",
      sub: "Cada categoría tiene su propio apartado: explora la colección y encuentra tu firma personal.",
      ...(isObj(rawValue(r, "homepage.collections"))
        ? (rawValue(r, "homepage.collections") as AnyRecord)
        : {}),
    } as SiteSettings["collections"],
    homepage: {
      sections: (() => {
        const v = rawValue(r, "homepage.sections");
        if (!Array.isArray(v)) {
          return SETTING_DEFS_BY_KEY["homepage.sections"].defaultValue as HomeSectionConfig[];
        }
        return (v.filter(isObj) as HomeSectionConfig[])
          .filter((s) => HOME_SECTIONS_CATALOG.some((c) => c.id === s.id))
          .map((s) => ({ id: s.id, visible: s.visible !== false }));
      })(),
    },
    footer: {
      brandPhrase: str(footerRaw.brandPhrase, String(footerDef.brandPhrase)),
      pickupNote: str(footerRaw.pickupNote, String(footerDef.pickupNote)),
      pickupPlace: str(footerRaw.pickupPlace, String(footerDef.pickupPlace)),
      newsletterNote: str(footerRaw.newsletterNote, String(footerDef.newsletterNote)),
    },
    social,
    contact: {
      email: str(rawValue(r, "contact.email"), "atencion@fuperfumes.com"),
      phone: str(rawValue(r, "contact.phone"), "800-737-4072"),
      whatsapp: str(rawValue(r, "contact.whatsapp")),
      scheduleDays,
      scheduleHours,
      schedules,
    },
    payments: {
      methods: (() => {
        const v = rawValue(r, "payment.methods_display");
        if (Array.isArray(v)) {
          return (v.filter(isObj) as PaymentMethodInfo[]).map((m, i) => ({
            id: str(m.id, `metodo-${i}`),
            label: str(m.label, "MÉTODO"),
            hint: str(m.hint),
            active: m.active !== false,
          }));
        }
        return SETTING_DEFS_BY_KEY["payment.methods_display"].defaultValue as PaymentMethodInfo[];
      })(),
      bank: {
        bank: "",
        holder: "",
        account: "",
        clabe: "",
        instructions: "Al confirmar tu reserva te compartimos los datos para transferir el anticipo del 50%; el 50% restante se paga al momento de la entrega. Valida tu pago el equipo de F&U.",
        ...(isObj(rawValue(r, "payment.bank_info"))
          ? (rawValue(r, "payment.bank_info") as AnyRecord)
          : {}),
      },
    },
    sizeImages: {
      small: "/products/bottle-30.png",
      medium: "/products/bottle-50.png",
      large: "/products/bottle-100.png",
      ...(isObj(rawValue(r, "product.size_images"))
        ? (rawValue(r, "product.size_images") as AnyRecord)
        : {}),
    },
    newsletter: {
      invitation: str(rawValue(r, "newsletter.invitation"), invitationDefault),
      confirmEmail: str(rawValue(r, "newsletter.confirm_email"), "hola@fuperfumes.com"),
      frequency: str(rawValue(r, "newsletter.frequency"), "semanal"),
    },
    seo: {
      metaTitle: str(rawValue(r, "seo.meta_title"), "F&U Perfumes — Aromas que enamoran. Detalles que cuentan."),
      metaDescription: str(rawValue(r, "seo.meta_description"), "Perfumería de lujo por encargo. Fragancias originales para ella, para él y unisex en eau de parfum, elixir y body mist. Selección limitada MMXXVI."),
      ogImage: str(rawValue(r, "seo.og_image")),
      twitterCard: str(rawValue(r, "seo.twitter_card"), "summary_large_image"),
    },
    legal: {
      rfc: str(rawValue(r, "legal.rfc")),
      razonSocial: str(rawValue(r, "legal.razon_social")),
      domicilioFiscal: str(rawValue(r, "legal.domicilio_fiscal")),
    },
  };
}

/** Convierte la vista tipada completa en el mapa raw { clave → valor }. */
export function settingsToRaw(s: SiteSettings): AnyRecord {
  const raw: AnyRecord = {
    "general.store_name": s.general.storeName,
    "general.tagline": s.general.tagline,
    "general.logo": s.general.logo,
    "general.favicon": s.general.favicon,
    "footer.brand": {
      brandPhrase: s.footer.brandPhrase,
      pickupNote: s.footer.pickupNote,
      pickupPlace: s.footer.pickupPlace,
      newsletterNote: s.footer.newsletterNote,
    },
    "product.size_images": { ...s.sizeImages },
    "hero.slides": s.hero.slides,
    "homepage.marquee": s.marquee,
    "homepage.featured": { ...s.featured },
    "homepage.collections": { ...s.collections },
    "homepage.sections": s.homepage.sections,
    "social.instagram": s.social.instagram,
    "social.facebook": s.social.facebook,
    "social.tiktok": s.social.tiktok,
    "social.twitter": s.social.twitter,
    "social.pinterest": s.social.pinterest,
    "social.youtube": s.social.youtube,
    "contact.email": s.contact.email,
    "contact.phone": s.contact.phone,
    "contact.whatsapp": s.contact.whatsapp,
    "contact.schedules": s.contact.schedules,
    "payment.methods_display": s.payments.methods,
    "payment.bank_info": { ...s.payments.bank },
    "newsletter.invitation": s.newsletter.invitation,
    "newsletter.confirm_email": s.newsletter.confirmEmail,
    "newsletter.frequency": s.newsletter.frequency,
    "seo.meta_title": s.seo.metaTitle,
    "seo.meta_description": s.seo.metaDescription,
    "seo.og_image": s.seo.ogImage,
    "seo.twitter_card": s.seo.twitterCard,
    "legal.rfc": s.legal.rfc,
    "legal.razon_social": s.legal.razonSocial,
    "legal.domicilio_fiscal": s.legal.domicilioFiscal,
  };
  return raw;
}

/**
 * Legacy: convierte el blob único (fila antigua de site_settings) al
 * mapa raw key-value. Los campos planos del hero se vuelven slide[0].
 */
export function legacyBlobToRaw(blob: unknown): AnyRecord {
  if (!isObj(blob)) return {};
  const b = blob as Partial<SiteSettings> & AnyRecord;
  const raw: AnyRecord = {};

  if (b.hero && isObj(b.hero)) {
    const h = b.hero as Partial<HeroSettings> & AnyRecord;
    const slide: HeroSlide = {
      ...(DEFAULT_HERO_SLIDE as HeroSlide),
      badge: str(h.badge, DEFAULT_HERO_SLIDE.badge),
      titleTop: str(h.titleTop, DEFAULT_HERO_SLIDE.titleTop),
      titleHighlight: str(h.titleHighlight, DEFAULT_HERO_SLIDE.titleHighlight),
      titleBottom: str(h.titleBottom, DEFAULT_HERO_SLIDE.titleBottom),
      description: str(h.description, DEFAULT_HERO_SLIDE.description),
      ctaLabel: str(h.ctaLabel, DEFAULT_HERO_SLIDE.ctaLabel),
      image: str(h.image, DEFAULT_HERO_SLIDE.image),
      stats: Array.isArray(h.stats)
        ? (h.stats.filter(isObj) as HeroStats[]).map((st) => ({
            n: str(st.n),
            l: str(st.l),
          }))
        : DEFAULT_HERO_SLIDE.stats,
      id: "slide-principal",
    };
    raw["hero.slides"] = [slide];
  }
  if (Array.isArray(b.marquee)) raw["homepage.marquee"] = b.marquee;
  if (b.featured && isObj(b.featured)) raw["homepage.featured"] = b.featured;
  if (b.collections && isObj(b.collections)) raw["homepage.collections"] = b.collections;
  if (b.footer && isObj(b.footer)) raw["footer.brand"] = b.footer;
  if (b.social && isObj(b.social)) {
    const so = b.social as AnyRecord;
    if (so.instagram) raw["social.instagram"] = so.instagram;
    if (so.facebook) raw["social.facebook"] = so.facebook;
    if (so.tiktok) raw["social.tiktok"] = so.tiktok;
    if (so.youtube) raw["social.youtube"] = so.youtube;
    if (so.whatsapp) raw["contact.whatsapp"] = so.whatsapp;
  }
  if (b.contact && isObj(b.contact)) {
    const c = b.contact as AnyRecord;
    if (c.email) raw["contact.email"] = c.email;
    if (c.phone) raw["contact.phone"] = c.phone;
  }
  if (b.payments && isObj(b.payments)) {
    const p = b.payments as AnyRecord;
    if (Array.isArray(p.methods)) raw["payment.methods_display"] = p.methods;
    if (isObj(p.bank)) raw["payment.bank_info"] = p.bank;
  }
  if (b.sizeImages && isObj(b.sizeImages)) raw["product.size_images"] = b.sizeImages;

  return raw;
}

/**
 * Compatibilidad hacia atrás: firma histórica mergeSettings(blob).
 * Acepta un blob legacy y devuelve la vista tipada completa.
 */
export function mergeSettings(stored: unknown): SiteSettings {
  if (stored && isObj(stored) && "hero" in stored && !("hero.slides" in (stored as AnyRecord))) {
    return rawToSettings(legacyBlobToRaw(stored));
  }
  return rawToSettings(stored as AnyRecord | null);
}

/**
 * Aplica un patch por secciones (formato histórico de /api/admin/settings)
 * sobre la vista actual y devuelve el mapa raw resultante para guardar.
 *
 *  · patch.hero con campos planos (sin slides) → edita slides[0]
 *  · patch.contact.schedules ausente → se deriva de scheduleDays/Hours
 */
export function applySettingsPatch(
  current: SiteSettings,
  patch: AnyRecord
): { raw: AnyRecord; settings: SiteSettings } {
  const next: SiteSettings = structuredClone(current);
  const LEGACY_HERO_FIELDS = [
    "badge",
    "titleTop",
    "titleHighlight",
    "titleBottom",
    "description",
    "ctaLabel",
    "image",
    "stats",
  ] as const;

  for (const [key, value] of Object.entries(patch)) {
    switch (key) {
      case "general":
        if (isObj(value)) next.general = { ...next.general, ...(value as AnyRecord) } as SiteSettings["general"];
        break;
      case "hero":
        if (isObj(value)) {
          const h = value as AnyRecord;
          if (Array.isArray(h.slides)) {
            const slides = parseSlides(h.slides);
            next.hero = heroViewFromSlides(
              slides.length > 0 ? slides : [DEFAULT_HERO_SLIDE]
            );
          } else {
            // Patch legacy: los campos planos editan el primer slide.
            const slides = next.hero.slides.length > 0
              ? structuredClone(next.hero.slides)
              : [structuredClone(DEFAULT_HERO_SLIDE)];
            for (const f of LEGACY_HERO_FIELDS) {
              if (f in h) {
                (slides[0] as AnyRecord)[f] = h[f];
              }
            }
            next.hero = heroViewFromSlides(slides);
          }
        }
        break;
      case "marquee":
        if (Array.isArray(value)) next.marquee = strArr(value, next.marquee);
        break;
      case "featured":
        if (isObj(value)) next.featured = { ...next.featured, ...(value as AnyRecord) } as SiteSettings["featured"];
        break;
      case "collections":
        if (isObj(value)) next.collections = { ...next.collections, ...(value as AnyRecord) } as SiteSettings["collections"];
        break;
      case "homepage":
        if (isObj(value)) {
          const hp = value as AnyRecord;
          if (Array.isArray(hp.sections)) {
            const seen = new Set<string>();
            const sections = (hp.sections.filter(isObj) as HomeSectionConfig[])
              .filter((s) => {
                if (!HOME_SECTIONS_CATALOG.some((c) => c.id === s.id) || seen.has(s.id)) return false;
                seen.add(s.id);
                return true;
              })
              .map((s) => ({ id: s.id as HomeSectionId, visible: s.visible !== false }));
            // Las secciones que faltan en el patch se añaden al final (visibles).
            for (const c of HOME_SECTIONS_CATALOG) {
              if (!seen.has(c.id)) sections.push({ id: c.id, visible: true });
            }
            next.homepage.sections = sections;
          }
        }
        break;
      case "footer":
        if (isObj(value)) next.footer = { ...next.footer, ...(value as AnyRecord) } as SiteSettings["footer"];
        break;
      case "social":
        if (isObj(value)) next.social = { ...next.social, ...(value as AnyRecord) } as SiteSettings["social"];
        break;
      case "contact":
        if (isObj(value)) {
          const c = value as AnyRecord;
          next.contact = { ...next.contact, ...c } as SiteSettings["contact"];
          if (!Array.isArray(c.schedules)) {
            // Deriva schedules de los campos planos si el patch es legacy
            const days = str(c.scheduleDays, next.contact.scheduleDays);
            const hours = str(c.scheduleHours, next.contact.scheduleHours);
            const currentFirst = next.contact.schedules[0];
            if (currentFirst && currentFirst.days === next.contact.scheduleDays && currentFirst.hours === next.contact.scheduleHours) {
              next.contact.schedules = [{ days, hours }];
            }
          }
        }
        break;
      case "payments":
        if (isObj(value)) {
          const p = value as AnyRecord;
          if (Array.isArray(p.methods)) {
            next.payments.methods = (p.methods.filter(isObj) as PaymentMethodInfo[]).map((m, i) => ({
              id: str(m.id, `metodo-${i}`),
              label: str(m.label, "MÉTODO"),
              hint: str(m.hint),
              active: m.active !== false,
            }));
          }
          if (isObj(p.bank)) next.payments.bank = { ...next.payments.bank, ...p.bank };
        }
        break;
      case "sizeImages":
        if (isObj(value)) next.sizeImages = { ...next.sizeImages, ...(value as AnyRecord) };
        break;
      case "newsletter":
        if (isObj(value)) next.newsletter = { ...next.newsletter, ...(value as AnyRecord) } as SiteSettings["newsletter"];
        break;
      case "seo":
        if (isObj(value)) next.seo = { ...next.seo, ...(value as AnyRecord) } as SiteSettings["seo"];
        break;
      case "legal":
        if (isObj(value)) next.legal = { ...next.legal, ...(value as AnyRecord) } as SiteSettings["legal"];
        break;
      default:
        break; // claves desconocidas se ignoran (la API valida por allowlist)
    }
  }

  return { raw: settingsToRaw(next), settings: next };
}
