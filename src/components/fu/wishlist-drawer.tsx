"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Heart, ShoppingBag, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { formatMXN } from "@/lib/types";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";

export function WishlistDrawer() {
  const wishOpen = useStore((s) => s.wishOpen);
  const setWishOpen = useStore((s) => s.setWishOpen);
  const wishlist = useStore((s) => s.wishlist);
  const removeFromWishlist = useStore((s) => s.removeFromWishlist);
  const addWishToCart = useStore((s) => s.addWishToCart);
  const router = useRouter();

  const total = wishlist.reduce((a, w) => a + w.price, 0);

  return (
    <Sheet open={wishOpen} onOpenChange={setWishOpen}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 border-black/10 p-0 sm:max-w-md"
      >
        <div className="border-b border-ink/8 px-5 py-4">
          <SheetTitle className="font-serif text-2xl font-semibold text-ink">
            Wishlist <span className="text-gold-deep">({wishlist.length})</span>
          </SheetTitle>
          <SheetDescription className="text-[12px] text-muted-foreground">
            Tus fragancias guardadas para después
          </SheetDescription>
        </div>

        {wishlist.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gold-soft/40">
              <Heart className="h-7 w-7 text-gold-deep" />
            </span>
            <p className="font-serif text-2xl italic text-ink">
              Aún no guardas nada
            </p>
            <p className="max-w-[240px] text-[13px] text-muted-foreground">
              Toca el corazón en cualquier fragancia para conservarla aquí.
            </p>
            <button
              onClick={() => {
                setWishOpen(false);
                router.push("/novedades");
              }}
              className="focusable bg-gold-gradient mt-2 rounded-full px-7 py-3 text-[13px] font-semibold text-ink transition-transform duration-300 hover:scale-105"
            >
              Descubrir fragancias
            </button>
          </div>
        ) : (
          <>
            <div className="fu-scroll max-h-[52vh] flex-1 overflow-y-auto px-5 py-4">
              <div className="grid grid-cols-2 gap-3">
                <AnimatePresence initial={false}>
                  {wishlist.map((w) => (
                    <motion.div
                      key={w.productId}
                      layout
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.3 }}
                      className="relative rounded-2xl border border-ink/8 bg-white p-2.5"
                    >
                      <button
                        onClick={() => removeFromWishlist(w.productId)}
                        aria-label={`Quitar ${w.name} de wishlist`}
                        className="focusable absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-white/80 text-ink/50 shadow-sm transition-colors hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      <div className="relative aspect-square overflow-hidden rounded-xl bg-pearl">
                        <Image
                          src={w.image}
                          alt={w.name}
                          fill
                          sizes="160px"
                          className="object-contain p-2 mix-blend-multiply"
                        />
                      </div>
                      <p className="mt-2 truncate font-serif text-[14px] font-semibold text-ink">
                        {w.name}
                      </p>
                      <p className="truncate text-[10.5px] italic text-gold-deep">
                        {w.subtitle}
                      </p>
                      <p className="mt-1 font-serif text-[15px] font-semibold text-ink">
                        {formatMXN(w.price)}
                      </p>
                      <button
                        onClick={() => {
                          addWishToCart(w);
                          toast.success(`${w.name} movida al carrito`, {
                            description: "Pieza por encargo — lista en ~2 semanas",
                          });
                        }}
                        className="focusable mt-2 flex w-full items-center justify-center gap-1.5 rounded-full border border-gold/50 bg-gold-soft/30 px-3 py-2 text-[11px] font-semibold text-gold-deep transition-all duration-300 hover:bg-gold-gradient hover:text-ink"
                      >
                        <ShoppingBag className="h-3 w-3" />
                        Al carrito
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>
            <div className="space-y-2 border-t border-ink/8 bg-pearl-deep/40 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="flex items-baseline justify-between">
                <span className="text-[13px] text-muted-foreground">
                  {wishlist.length === 1
                    ? "1 fragancia guardada"
                    : `${wishlist.length} fragancias guardadas`}
                </span>
                <span className="font-serif text-xl font-semibold text-gold-gradient">
                  {formatMXN(total)}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Valor de tu wishlist · mueve al carrito para reservar por
                encargo
              </p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
