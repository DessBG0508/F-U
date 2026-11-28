"use client";

import { AnimatePresence, motion } from "framer-motion";
/* motion sigue usándose para el menú móvil y los badges; el header en
 * cambio se renderiza ESTÁTICO (ver comentario en <motion.header>). */
import { Heart, Menu, ShoppingBag, User, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { CATEGORY_LOGO_BG, THEMES, THEME_ORDER } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { FuLogo, FuWordmark } from "./fu-logo";
import { NavbarSearch } from "./navbar-search";
import { useSettings } from "./settings-provider";

type MeUser = { id: string; name: string; email: string } | null;

export function Navbar() {
  const s = useSettings();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [me, setMe] = useState<MeUser>(null);
  const pathname = usePathname();
  const router = useRouter();
  const cartCount = useStore((s) => s.cart.reduce((a, i) => a + i.qty, 0));
  const wishCount = useStore((s) => s.wishlist.length);
  const setCartOpen = useStore((s) => s.setCartOpen);
  const setWishOpen = useStore((s) => s.setWishOpen);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    let alive = true;
    const loadMe = () => {
      fetch("/api/auth/me")
        .then((r) => r.json())
        .then((d) => {
          if (alive) setMe(d.user ?? null);
        })
        .catch(() => {});
    };
    loadMe();
    /* El estado de sesión cambia sin navegación (login/logout en /cuenta,
     * registro) → evento first-party para sincronizar el avatar. */
    window.addEventListener("fu:auth-changed", loadMe);
    return () => {
      alive = false;
      window.removeEventListener("fu:auth-changed", loadMe);
    };
  }, [pathname]);

  const isActive = (href: string) => pathname === href;

  /* COLOR DE MARCA POR SECCIÓN — el emblema y las letras oficiales de la
   * navbar se tiñen con la paleta del universo activo: plata en /hombre,
   * oceánico en /unisex, blush en /kits, dorado por defecto (inicio,
   * /mujer, /cuenta…). Solo la barra superior cambia — el footer queda
   * siempre dorado (identidad fija de la marca). */
  const activeBrandTheme =
    THEME_ORDER.map((k) => THEMES[k]).find(
      (t) => t.key !== "NOVEDADES" && pathname.startsWith(t.href)
    ) ?? null;
  const brandBg = activeBrandTheme
    ? CATEGORY_LOGO_BG[activeBrandTheme.key]
    : "bg-gold-gradient";
  /* Cuenta: navegación client-side con fallback. Si la pestaña quedó con
   * una sesión vieja y el router está muerto (fallo de RSC), abrimos la
   * página con navegación completa para que el clic SIEMPRE responda. */
  const goAccount = () => {
    try {
      const p = router.push("/cuenta") as unknown as
        | Promise<boolean>
        | undefined;
      if (p && typeof p.catch === "function") {
        /* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- fallback deliberado si el router está muerto (sesión vieja) */
        p.catch(() => window.location.assign("/cuenta"));
      }
    } catch {
      /* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- fallback deliberado si el router está muerto (sesión vieja) */
      window.location.assign("/cuenta");
    }
  };
  const themeFor = (href: string) =>
    THEME_ORDER.map((k) => THEMES[k]).find((t) => t.href === href);

  const NAV_LINKS = THEME_ORDER.map((k) => ({
    href: THEMES[k].href,
    label: THEMES[k].label,
    dot: THEMES[k].key === "MUJER" ? "var(--color-gold)" : THEMES[k].key === "HOMBRE" ? "var(--color-silver-mid)" : THEMES[k].key === "UNISEX" ? "var(--color-ocean-bright)" : THEMES[k].key === "KIT" ? "var(--color-blush)" : "var(--color-gold-bright)",
    theme: THEMES[k],
  }));

  /* FIX UX — el header ya NO se anima desde fuera de pantalla:
   * framer-motion estampa `translateY(-90px)` en el HTML SSR, así que con
   * red lenta (3G) o hidratación demorada la barra "no aparecía" durante
   * segundos. Ahora el HTML llega visible de inmediato (cero dependencia
   * de JS para ver la navegación; además mejora LCP/CLS). La entrada
   * suave se logra con una animación CSS pura sin estado inicial oculto. */
  return (
    <header
      className={cn(
        "fu-nav-enter fixed inset-x-0 top-0 z-50 transition-all duration-500",
        scrolled
          ? "glass-strong shadow-[0_10px_40px_-18px_rgba(42,31,38,0.25)]"
          : "bg-transparent border-b border-transparent"
      )}
    >
      <nav
        aria-label="Navegación principal"
        className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8"
      >
        {/* Wordmark (logo editable desde el CMS) */}
        <Link
          href="/"
          className="focusable group flex flex-col items-start leading-none"
          aria-label={`${s.general.storeName} — inicio`}
        >
          {s.general.logo ? (
            <Image
              src={s.general.logo}
              alt={s.general.storeName}
              width={120}
              height={36}
              unoptimized
              className="h-9 w-auto object-contain"
            />
          ) : (
            <>
              {/* Marca oficial: emblema (frasco + filigranas) + monograma
               * de letras U&F — ambos como máscara CSS, teñidos con la
               * paleta del universo activo (bg-brandBg). */}
              <span className="flex items-center gap-2.5">
                <FuLogo className={cn("h-10 w-11 shrink-0", brandBg)} />
                <span className="flex flex-col items-start leading-none">
                  {/* FIX móvil — tamaños compactos que caben (con el kicker)
                   * en las 3 filas del bloque de 68 px sin cortarse. */}
                  <FuWordmark
                    className={cn(
                      "h-7 w-8 min-[420px]:h-8 min-[420px]:w-9",
                      brandBg
                    )}
                  />
                  <span className="kicker mt-1 hidden text-[8.5px] text-muted-foreground min-[420px]:block">
                    Perfumes
                  </span>
                </span>
              </span>
            </>
          )}
        </Link>

        {/* Categories — desktop */}
        <div className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => {
            const active = isActive(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "focusable group flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-medium transition-all duration-300",
                  active
                    ? l.theme.navActiveClass
                    : "text-ink/80 hover:bg-white/70 hover:text-ink hover:shadow-sm"
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full transition-transform duration-300",
                    !active && "group-hover:scale-150"
                  )}
                  style={{ background: active ? "currentColor" : l.dot }}
                />
                {l.label}
              </Link>
            );
          })}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <NavbarSearch />
          {/* Cuenta */}
          <button
            onClick={goAccount}
            aria-label={me ? "Mi cuenta" : "Iniciar sesión o crear cuenta"}
            className={cn(
              "focusable relative flex h-10 items-center justify-center rounded-full text-ink/80 transition-all duration-300 hover:bg-white/80 hover:text-ink hover:shadow-sm",
              me ? "w-10" : "w-10"
            )}
          >
            {me ? (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold-gradient font-serif text-[13px] font-semibold text-ink">
                {me.name.charAt(0).toUpperCase()}
              </span>
            ) : (
              <User className="h-[18px] w-[18px]" />
            )}
          </button>
          <IconButton
            label="Wishlist"
            count={wishCount}
            onClick={() => setWishOpen(true)}
            color="var(--color-gold)"
          >
            <Heart className="h-[18px] w-[18px]" />
          </IconButton>
          <IconButton
            label="Carrito"
            count={cartCount}
            onClick={() => setCartOpen(true)}
            color="var(--color-gold-bright)"
          >
            <ShoppingBag className="h-[18px] w-[18px]" />
          </IconButton>
          <button
            className="focusable flex h-10 w-10 items-center justify-center rounded-full text-ink/80 transition-colors hover:bg-white/70 md:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </button>
        </div>
      </nav>

      {/* Mobile menu (este sí usa motion: ya está hidratado al abrirlo) */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            /* FIX responsive/accesibilidad — fondo OPACO: con bg-white/95
             * el texto del hero se leía a través del menú en móvil (mala
             * legibilidad sobre todo con poca luz). Sólido + sombra. */
            className="overflow-hidden border-t border-ink/5 bg-white shadow-[0_24px_48px_-20px_rgba(42,31,38,0.28)] md:hidden"
          >
            <div className="space-y-1 px-4 py-4">
              {NAV_LINKS.map((l) => {
                const active = isActive(l.href);
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "focusable flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-[15px] font-medium transition-colors",
                      active
                        ? l.theme.navActiveClass
                        : "text-ink hover:bg-white/80"
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: active ? "currentColor" : l.dot }}
                    />
                    {l.label}
                  </Link>
                );
              })}
              <Link
                href="/cuenta"
                onClick={() => setMobileOpen(false)}
                className="focusable flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-[15px] font-medium text-ink transition-colors hover:bg-white/80"
              >
                <User className="h-4 w-4 text-gold-deep" />
                {me ? "Mi cuenta" : "Iniciar sesión / Crear cuenta"}
              </Link>
              <p className="px-4 pt-2 text-[11px] text-muted-foreground">
                Reserva por encargo · 2 semanas de anticipación · Sin envíos
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

function IconButton({
  children,
  label,
  count,
  onClick,
  color,
}: {
  children: React.ReactNode;
  label: string;
  count: number;
  onClick: () => void;
  color: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="focusable relative flex h-10 w-10 items-center justify-center rounded-full text-ink/80 transition-all duration-150 hover:bg-white/80 hover:text-ink hover:shadow-sm active:scale-95 disabled:pointer-events-none disabled:opacity-60"
    >
      {children}
      <AnimatePresence>
        {count > 0 && (
          <motion.span
            key={count}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ type: "spring", stiffness: 500, damping: 22 }}
            className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold text-ink"
            style={{ background: color }}
          >
            {count}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
