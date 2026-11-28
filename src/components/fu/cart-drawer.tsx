"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Clock, ShoppingBag, Trash2, Wallet, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { formatMXN } from "@/lib/types";
import { DEPOSIT_RATE, depositAmount, remainingAmount } from "@/lib/payments/constants";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { QtyStepper } from "./product-modal";

export function CartDrawer() {
  const cartOpen = useStore((s) => s.cartOpen);
  const setCartOpen = useStore((s) => s.setCartOpen);
  const cart = useStore((s) => s.cart);
  const setQty = useStore((s) => s.setQty);
  const removeFromCart = useStore((s) => s.removeFromCart);
  const clearCart = useStore((s) => s.clearCart);
  const setCheckoutOpen = useStore((s) => s.setCheckoutOpen);
  const router = useRouter();

  const subtotal = cart.reduce((a, i) => a + i.price * i.qty, 0);

  const checkout = () => {
    if (cart.length === 0) return;
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  return (
    <Sheet open={cartOpen} onOpenChange={setCartOpen}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 border-black/10 p-0 sm:max-w-md"
      >
        <div className="flex items-center justify-between border-b border-ink/8 px-5 py-4">
          <div>
            <SheetTitle className="font-serif text-2xl font-semibold text-ink">
              Tu selección{" "}
              <span className="text-gold-deep">({cart.length})</span>
            </SheetTitle>
            <SheetDescription className="text-[12px] text-muted-foreground">
              Revisa tus piezas antes de reservar {/* A3: el "por encargo /
              sin envíos" se dice una sola vez, en el resumen */}
            </SheetDescription>
          </div>
          {cart.length > 0 && (
            <button
              onClick={() => {
                clearCart();
                toast("Carrito vaciado");
              }}
              className="focusable flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Vaciar
            </button>
          )}
        </div>

        {cart.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gold-soft/40">
              <ShoppingBag className="h-7 w-7 text-gold-deep" />
            </span>
            <p className="font-serif text-2xl italic text-ink">
              Tu selección está vacía
            </p>
            <p className="max-w-[240px] text-[13px] text-muted-foreground">
              Descubre la colección y elige tu universo olfativo.
            </p>
            <button
              onClick={() => {
                setCartOpen(false);
                router.push("/novedades");
              }}
              className="focusable bg-gold-gradient mt-2 rounded-full px-7 py-3 text-[13px] font-semibold text-ink transition-transform duration-300 hover:scale-105"
            >
              Explorar la colección
            </button>
          </div>
        ) : (
          <>
            <div className="fu-scroll max-h-[46vh] flex-1 space-y-3 overflow-y-auto px-5 py-4">
              <AnimatePresence initial={false}>
                {cart.map((item) => (
                  <motion.div
                    key={`${item.productId}-${item.sizeMl}`}
                    layout
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 40 }}
                    transition={{ duration: 0.3 }}
                    className="flex gap-3 rounded-2xl border border-ink/8 bg-white p-3"
                  >
                    <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl bg-pearl">
                      <Image
                        src={item.image}
                        alt={item.name}
                        fill
                        sizes="80px"
                        className="object-contain p-1.5 mix-blend-multiply"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-serif text-[15px] font-semibold text-ink">
                            {item.name}
                          </p>
                          <p className="font-mono text-[10.5px] text-muted-foreground">
                            {item.sizeLabel}
                          </p>
                        </div>
                        <button
                          onClick={() =>
                            removeFromCart(item.productId, item.sizeMl)
                          }
                          aria-label={`Eliminar ${item.name}`}
                          className="focusable text-ink/35 transition-colors hover:text-destructive"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between">
                        <QtyStepper
                          qty={item.qty}
                          onDec={() =>
                            setQty(item.productId, item.sizeMl, item.qty - 1)
                          }
                          onInc={() =>
                            setQty(item.productId, item.sizeMl, item.qty + 1)
                          }
                        />
                        <p className="font-serif text-[16px] font-semibold text-ink">
                          {formatMXN(item.price * item.qty)}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            <div className="space-y-3 border-t border-ink/8 bg-pearl-deep/40 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                <span>Subtotal</span>
                <span>{formatMXN(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                <span>Entrega personal · Sin envíos</span>
                <span className="font-medium text-gold-deep">Incluida</span>
              </div>
              <div className="hairline" />
              <div className="flex items-baseline justify-between">
                <span className="font-serif text-lg italic text-ink">
                  Total
                </span>
                <span className="font-serif text-[28px] font-semibold text-gold-gradient">
                  {formatMXN(subtotal)}
                </span>
              </div>
              {/* Política de pago F&U: anticipo 50% para reservar + saldo
               * contra entrega — visible ANTES de confirmar la reserva. */}
              {subtotal > 0 && (
                <div className="rounded-2xl border border-gold/30 bg-gold-soft/20 px-3.5 py-2.5 text-[12px] text-ink/80">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Wallet className="h-3.5 w-3.5 text-gold-deep" />
                      Anticipo ({Math.round(DEPOSIT_RATE * 100)}%) — para reservar
                    </span>
                    <span className="font-semibold text-ink">
                      {formatMXN(depositAmount(subtotal))}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="pl-5">Restante — al momento de la entrega</span>
                    <span className="font-medium text-ink/75">
                      {formatMXN(remainingAmount(subtotal))}
                    </span>
                  </div>
                </div>
              )}
              <button
                onClick={checkout}
                className="focusable bg-gold-gradient group relative flex h-[52px] w-full items-center justify-center gap-2.5 overflow-hidden rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98]"
              >
                <Clock className="h-4 w-4" />
                Reservar por encargo
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </button>
              <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                <Clock className="h-3 w-3" />
                Anticipo del 50% para reservar · el resto se paga al entregar
              </p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
