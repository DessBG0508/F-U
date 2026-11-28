"use client";

import { useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { switchAccountScope, useStore } from "@/lib/store";
import { apiFetch, anonSessionId } from "@/lib/api-client";
import { installChunkHealListener, retryImport } from "@/lib/dynamic-retry";
import { Footer } from "./footer";
import { Navbar } from "./navbar";
import { CookieConsent } from "./cookie-consent";
import { OverlayBoundary } from "./overlay-boundary";

/* Code splitting (performance budget < 200KB initial): los overlays
 * solo se cargan cuando el usuario los abre — no viajan en el bundle
 * inicial de la home. Cada import va envuelto en retryImport(): si la
 * pestaña quedó con una sesión vieja (servidor reiniciado) y el chunk
 * ya no existe, reintenta y al final autorrepara recargando una vez. */
const CartDrawer = dynamic(
  () => retryImport(() => import("./cart-drawer").then((m) => m.CartDrawer)),
  { ssr: false }
);
const CheckoutDialog = dynamic(
  () =>
    retryImport(() => import("./checkout-dialog").then((m) => m.CheckoutDialog)),
  { ssr: false }
);
const ProductModal = dynamic(
  () =>
    retryImport(() => import("./product-modal").then((m) => m.ProductModal)),
  { ssr: false }
);
const WishlistDrawer = dynamic(
  () =>
    retryImport(() => import("./wishlist-drawer").then((m) => m.WishlistDrawer)),
  { ssr: false }
);

/**
 * Chrome compartido de la tienda: navbar fija, footer con boletín,
 * overlays (modal de producto, carrito, wishlist, checkout) y banner
 * de cookies. Lo usan el inicio y todas las páginas de categoría.
 */
export function SiteShell({ children }: { children: React.ReactNode }) {
  /* Rehidratación POR CUENTA: primero resolvemos la sesión activa y
   * cambiamos al bucket de esa cuenta (o al anónimo); después hidratamos
   * carrito/wishlist desde SU bucket — nunca se mezclan entre cuentas. */
  useEffect(() => {
    let alive = true;
    installChunkHealListener(); // self-heal de sesión vieja (chunks muertos)
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        const data = await res.json();
        if (alive) switchAccountScope(data.user?.id ?? null);
      } catch {
        if (alive) switchAccountScope(null);
      }
      void useStore.persist.rehydrate();
    })();
    return () => {
      alive = false;
    };
  }, []);

  /* CARRITO ABANDONADO — ping con debounce al cambiar el carrito.
   * Snapshot (items+total) en cart_pings; el worker del email envía
   * abandoned_cart 1 h después SOLO si hay email de sesión y el
   * carrito no se convirtió (checkout) ni se vació. Sin sesión el ping
   * se guarda sin email y no genera envío (privacidad por defecto). */
  const cart = useStore((s) => s.cart);
  const pingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (pingTimer.current) clearTimeout(pingTimer.current);
    pingTimer.current = setTimeout(() => {
      if (cart.length === 0) {
        // Carrito vacío → marca resuelto (idempotente en el servidor)
        void apiFetch("/api/cart/ping", {
          method: "POST",
          body: { items: [], total: 0 },
        }).catch(() => {});
        return;
      }
      const items = cart.map((i) => ({
        name: i.name,
        sizeLabel: i.sizeLabel,
        qty: i.qty,
        price: i.price,
      }));
      const total = items.reduce((a, i) => a + i.price * i.qty, 0);
      void apiFetch("/api/cart/ping", {
        method: "POST",
        body: { items, total },
        headers: { "x-fu-anon-sid": anonSessionId() },
      }).catch(() => {});
    }, 12_000); // debounce 12 s: no spamear mientras navega/ajusta
    return () => {
      if (pingTimer.current) clearTimeout(pingTimer.current);
    };
  }, [cart]);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-pearl text-ink">
      {/* AUDITORÍA A6 — skip link: primera tecla Tab salta al contenido */}
      <a
        href="#contenido"
        className="focusable sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-ink focus:px-5 focus:py-2.5 focus:text-[13px] focus:font-medium focus:text-white"
      >
        Saltar al contenido principal
      </a>
      <Navbar />
      <main id="contenido" tabIndex={-1} className="flex-1">
        {children}
      </main>
      <Footer />

      {/* Overlays — cada uno aislado: un fallo de render en uno no
       * tumba la página ni los demás overlays. */}
      <OverlayBoundary>
        <ProductModal />
      </OverlayBoundary>
      <OverlayBoundary>
        <CartDrawer />
      </OverlayBoundary>
      <OverlayBoundary>
        <WishlistDrawer />
      </OverlayBoundary>
      <OverlayBoundary>
        <CheckoutDialog />
      </OverlayBoundary>
      <CookieConsent />
    </div>
  );
}
