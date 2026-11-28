import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { Analytics } from "@/components/fu/ga4-clarity";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { SettingsProvider, type PaymentAccountPublic } from "@/components/fu/settings-provider";
import { getSettings, listActiveBanners, listActivePaymentAccounts } from "@/lib/data";
import { DEFAULT_SETTINGS, type BannerPublic, type SiteSettings } from "@/lib/settings";
import { buildAlternates, siteUrl } from "@/lib/seo";

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["200", "300", "400", "500", "600"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  /* CLS/LCP: swap evita texto invisible mientras carga (web.dev) —
   * next/font además la auto-preloada con prioridad alta. */
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#fbf6f2",
  width: "device-width",
  initialScale: 1,
};

/** SEO 100% editable desde /admin (grupo seo + general).
 *
 *  · metadataBase = dominio canónico (env NEXT_PUBLIC_SITE_URL >
 *    SITE_URL > https://fuperfumes.com) — OG images y canonicals absolutos.
 *  · title con TEMPLATE: cada página aporta su title específico y cae
 *    automáticamente como "… | F&U Perfumes" (nada de títulos genéricos).
 *  · Hreflang es-MX + es-ES (misma versión ES para ambas regiones) +
 *    x-default; en-US queda preparado vía env SITE_LANGUAGES.
 */
export async function generateMetadata(): Promise<Metadata> {
  let s: SiteSettings = DEFAULT_SETTINGS;
  try {
    s = await getSettings();
  } catch (error) {
    console.error("generateMetadata: sin configuración", error);
  }

  const title = s.seo.metaTitle || `${s.general.storeName} — ${s.general.tagline}`;
  const description = s.seo.metaDescription;
  const ogImages = s.seo.ogImage ? [{ url: s.seo.ogImage }] : undefined;
  const storeName = s.general.storeName || "F&U Perfumes";

  return {
    metadataBase: new URL(siteUrl()),
    title: {
      default: title,
      template: `%s | ${storeName}`,
    },
    description,
    applicationName: storeName,
    keywords: [
      "perfumes de lujo",
      "perfumería selectiva",
      "eau de parfum",
      "elixir",
      "body mist",
      storeName,
      "reserva por encargo",
    ],
    authors: [{ name: storeName }],
    creator: storeName,
    publisher: storeName,
    formatDetection: { telephone: false },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    alternates: buildAlternates(""),
    openGraph: {
      title,
      description,
      siteName: storeName,
      locale: "es_MX",
      type: "website",
      images: ogImages,
    },
    twitter: {
      card: s.seo.twitterCard === "summary" ? "summary" : "summary_large_image",
      title,
      description,
      images: s.seo.ogImage ? [s.seo.ogImage] : undefined,
    },
    icons: s.general.favicon
      ? { icon: s.general.favicon, apple: s.general.favicon }
      : undefined,
  };
}

/**
 * PRECONNECT — Core Web Vitals (acelerar 3rd-parties antes del handshake):
 *  · Supabase (storage/API) solo si hay host configurado.
 *  · GA4 + Clarity solo si hay IDs — cero overhead si están desactivados.
 */
function Preconnects() {
  const links: { href: string; crossOrigin?: boolean }[] = [];
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabase) links.push({ href: new URL(supabase).origin, crossOrigin: true });
  if (process.env.NEXT_PUBLIC_GA4_ID) {
    links.push({ href: "https://www.googletagmanager.com" });
    links.push({ href: "https://www.google-analytics.com", crossOrigin: true });
  }
  if (process.env.NEXT_PUBLIC_CLARITY_ID) {
    links.push({ href: "https://www.clarity.ms", crossOrigin: true });
  }
  if (links.length === 0) return null;
  return (
    <>
      {links.map((l) => (
        <link
          key={l.href}
          rel="preconnect"
          href={l.href}
          {...(l.crossOrigin ? { crossOrigin: "anonymous" } : {})}
        />
      ))}
    </>
  );
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let settings: SiteSettings = DEFAULT_SETTINGS;
  let paymentAccounts: PaymentAccountPublic[] = [];
  let banners: BannerPublic[] = [];
  try {
    /* Lecturas públicas cacheadas (1 h, invalidadas al mutar desde /admin):
     * el layout deja de gollear el pooler en cada request. */
    const [s, accounts, activeBanners] = await Promise.all([
      getSettings(),
      listActivePaymentAccounts().catch(() => []),
      listActiveBanners().catch(() => []),
    ]);
    settings = s;
    paymentAccounts = accounts;
    banners = activeBanners.map((b) => ({
      id: b.id,
      position: (["hero", "medium", "side"].includes(b.position)
        ? b.position
        : "medium") as BannerPublic["position"],
      imageUrl: b.imageUrl,
      linkUrl: b.linkUrl,
      alt: b.alt,
      startDate: b.startDate,
      endDate: b.endDate,
      sortOrder: b.sortOrder,
    }));
  } catch (error) {
    console.error("No se pudo cargar la configuración del sitio:", error);
  }

  return (
    <html lang="es-MX" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        <Preconnects />
      </head>
      <body
        className={`${cormorant.variable} ${inter.variable} ${geistMono.variable} antialiased bg-background text-foreground font-sans`}
      >
        <ThemeProvider>
          <SettingsProvider
            initial={settings}
            initialAccounts={paymentAccounts}
            initialBanners={banners}
          >
            {children}
            <Toaster position="bottom-center" duration={2600} />
            {/* Monitoring — no-ops fuera de Vercel (cero coste local).
                Analytics + Speed Insights activos al desplegar. */}
            <Analytics />
            <SpeedInsights />
          </SettingsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
