"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { trackEvent } from "@/lib/analytics-client";
import type { Product, SizeOption } from "./types";

/* =====================================================================
 * AISLAMIENTO POR CUENTA (buckets de localStorage)
 * El carrito y la wishlist viven en localStorage SEPARADOS por cuenta:
 *   · visitante (sin sesión) → fu-perfumes-store:anon
 *   · cuenta X               → fu-perfumes-store:u:<userId>
 * Al iniciar/cerrar sesión se cambia de bucket SIN mezclar contenido:
 * lo que hagas en una cuenta se queda en esa cuenta y no es visible
 * para otra cuenta ni para la sesión anónima (ni viceversa).
 * La clave legacy única "fu-perfumes-v1" (que mezclaba todas las
 * cuentas) se migra una sola vez al bucket anónimo.
 * ===================================================================== */

const PERSIST_NAME = "fu-perfumes-v1"; // nombre lógico interno de persist
const BUCKET_PREFIX = "fu-perfumes-store:";
const ANON_BUCKET = `${BUCKET_PREFIX}anon`;
const LEGACY_KEY = "fu-perfumes-v1"; // clave compartida anterior (bug)

let activeBucket = ANON_BUCKET;

function bucketFor(userId: string | null): string {
  return userId ? `${BUCKET_PREFIX}u:${userId}` : ANON_BUCKET;
}

function readBucket(bucket: string): string | null {
  try {
    const raw = localStorage.getItem(bucket);
    if (raw) return raw;
    /* Migración transparente: si aún no hay bucket anónimo pero existe
     * la clave legacy compartida, se sirve como punto de partida. */
    if (bucket === ANON_BUCKET) return localStorage.getItem(LEGACY_KEY);
    return null;
  } catch {
    return null;
  }
}

/* Storage de zustand-persist que enruta al bucket ACTIVO. */
const bucketStorage = {
  getItem: (_name: string) => readBucket(activeBucket),
  setItem: (_name: string, value: string) => {
    try {
      localStorage.setItem(activeBucket, value);
    } catch {
      /* cuota llena / modo privado: la sesión sigue sin persistencia */
    }
  },
  removeItem: (_name: string) => {
    try {
      localStorage.removeItem(activeBucket);
    } catch {
      /* noop */
    }
  },
};

export type CartItem = {
  productId: string;
  slug: string;
  name: string;
  subtitle: string;
  image: string;
  sizeMl: number;
  sizeLabel: string;
  price: number;
  qty: number;
};

export type WishItem = {
  productId: string;
  slug: string;
  name: string;
  subtitle: string;
  image: string;
  price: number;
  sizes: SizeOption[];
};

type StoreState = {
  cart: CartItem[];
  wishlist: WishItem[];
  cartOpen: boolean;
  wishOpen: boolean;
  checkoutOpen: boolean;
  activeProduct: Product | null;
  addToCart: (p: Product, size: SizeOption, qty?: number) => void;
  setQty: (productId: string, sizeMl: number, qty: number) => void;
  removeFromCart: (productId: string, sizeMl: number) => void;
  clearCart: () => void;
  toggleWishlist: (p: Product) => void;
  removeFromWishlist: (productId: string) => void;
  addWishToCart: (w: WishItem) => void;
  isWishlisted: (productId: string) => boolean;
  setCartOpen: (v: boolean) => void;
  setWishOpen: (v: boolean) => void;
  setCheckoutOpen: (v: boolean) => void;
  openProduct: (p: Product) => void;
  closeProduct: () => void;
};

export const useStore = create<StoreState>()(
  persist(
    (set, get) => ({
      cart: [],
      wishlist: [],
      cartOpen: false,
      wishOpen: false,
      checkoutOpen: false,
      activeProduct: null,

      addToCart: (p, size, qty = 1) => {
        // Funnel analytics: add_to_cart → GA4/Mixpanel vía /api/analytics
        trackEvent("add_to_cart", {
          product_id: p.id,
          slug: p.slug,
          name: p.name,
          size_ml: size.ml,
          price: size.price,
          qty,
          value: size.price * qty,
        });
        return set((s) => {
          const idx = s.cart.findIndex(
            (i) => i.productId === p.id && i.sizeMl === size.ml
          );
          let cart: CartItem[];
          if (idx >= 0) {
            cart = [...s.cart];
            cart[idx] = { ...cart[idx], qty: cart[idx].qty + qty };
          } else {
            cart = [
              ...s.cart,
              {
                productId: p.id,
                slug: p.slug,
                name: p.name,
                subtitle: p.subtitle,
                image: p.image,
                sizeMl: size.ml,
                sizeLabel: size.label ?? `${size.ml} ml`,
                price: size.price,
                qty,
              },
            ];
          }
          return { cart };
        });
      },

      setQty: (productId, sizeMl, qty) =>
        set((s) => ({
          cart: s.cart.map((i) =>
            i.productId === productId && i.sizeMl === sizeMl
              ? { ...i, qty: Math.max(1, Math.min(9, qty)) }
              : i
          ),
        })),

      removeFromCart: (productId, sizeMl) =>
        set((s) => ({
          cart: s.cart.filter(
            (i) => !(i.productId === productId && i.sizeMl === sizeMl)
          ),
        })),

      clearCart: () => set({ cart: [] }),

      toggleWishlist: (p) =>
        set((s) => {
          const exists = s.wishlist.some((w) => w.productId === p.id);
          if (exists) {
            return {
              wishlist: s.wishlist.filter((w) => w.productId !== p.id),
            };
          }
          return {
            wishlist: [
              ...s.wishlist,
              {
                productId: p.id,
                slug: p.slug,
                name: p.name,
                subtitle: p.subtitle,
                image: p.image,
                price: p.price,
                sizes: p.sizes,
              },
            ],
          };
        }),

      removeFromWishlist: (productId) =>
        set((s) => ({
          wishlist: s.wishlist.filter((w) => w.productId !== productId),
        })),

      addWishToCart: (w) => {
        const size =
          w.sizes && w.sizes.length > 0
            ? w.sizes[w.sizes.length - 1]
            : undefined;
        if (!size) return;
        trackEvent("add_to_cart", {
          product_id: w.productId,
          slug: w.slug,
          name: w.name,
          size_ml: size.ml,
          price: size.price,
          qty: 1,
          value: size.price,
          source: "wishlist",
        });
        set((s) => {
          const idx = s.cart.findIndex(
            (i) => i.productId === w.productId && i.sizeMl === size.ml
          );
          let cart: CartItem[];
          if (idx >= 0) {
            cart = [...s.cart];
            cart[idx] = { ...cart[idx], qty: cart[idx].qty + 1 };
          } else {
            cart = [
              ...s.cart,
              {
                productId: w.productId,
                slug: w.slug,
                name: w.name,
                subtitle: w.subtitle,
                image: w.image,
                sizeMl: size.ml,
                sizeLabel: size.label ?? `${size.ml} ml`,
                price: size.price,
                qty: 1,
              },
            ];
          }
          return {
            cart,
            wishlist: s.wishlist.filter((x) => x.productId !== w.productId),
          };
        });
      },

      isWishlisted: (productId) =>
        get().wishlist.some((w) => w.productId === productId),

      setCartOpen: (v) => set({ cartOpen: v }),
      setWishOpen: (v) => set({ wishOpen: v }),
      setCheckoutOpen: (v) => set({ checkoutOpen: v }),
      openProduct: (p) => set({ activeProduct: p }),
      closeProduct: () => set({ activeProduct: null }),
    }),
    {
      name: PERSIST_NAME,
      storage: createJSONStorage(() => bucketStorage),
      skipHydration: true,
      partialize: (s) => ({ cart: s.cart, wishlist: s.wishlist }),
    }
  )
);

/* =====================================================================
 * Cambio de scope por cuenta — usado en login/logout (account-view)
 * y en el bootstrap de sesión (site-shell).
 * ===================================================================== */

/**
 * Cambia el scope carrito/wishlist al entrar o salir de una cuenta.
 * · Guarda el estado vivo en el bucket ACTUAL (solo si ya hydrató —
 *   en el primer render la memoria está vacía y un flush la borraría).
 * · Carga el bucket destino en memoria, reemplazando el contenido
 *   anterior: cero mezcla entre cuentas.
 * Idempotente: si ya se está en ese bucket no hace nada.
 */
export function switchAccountScope(nextUserId: string | null): void {
  const nextBucket = bucketFor(nextUserId);
  if (nextBucket === activeBucket) return;

  if (useStore.persist.hasHydrated()) {
    try {
      const { cart, wishlist } = useStore.getState();
      localStorage.setItem(
        activeBucket,
        JSON.stringify({ state: { cart, wishlist }, version: 0 })
      );
    } catch {
      /* cuota llena: seguimos — persist ya mantuvo el bucket al día */
    }
  }

  activeBucket = nextBucket;

  let saved: { cart?: CartItem[]; wishlist?: WishItem[] } | null = null;
  try {
    const raw = localStorage.getItem(nextBucket);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        state?: { cart?: CartItem[]; wishlist?: WishItem[] };
      };
      saved = parsed.state ?? null;
    }
  } catch {
    saved = null;
  }

  useStore.setState({
    cart: Array.isArray(saved?.cart) ? (saved?.cart as CartItem[]) : [],
    wishlist: Array.isArray(saved?.wishlist)
      ? (saved?.wishlist as WishItem[])
      : [],
  });
}
