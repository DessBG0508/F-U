"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Banknote,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Landmark,
  Loader2,
  Phone,
  Sparkles,
  User,
  Wallet,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { trackEvent, trackPurchase } from "@/lib/analytics-client";
import { formatMXN } from "@/lib/types";
import { DEPOSIT_RATE, depositAmount, remainingAmount } from "@/lib/payments/constants";
import { cn } from "@/lib/utils";
import { apiFetch, botFields } from "@/lib/api-client";
import { useSettings, usePaymentAccounts } from "./settings-provider";
import { ComprobanteUpload } from "./comprobante-upload";
import { TurnstileWidget } from "./turnstile";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Phase = "form" | "sending" | "done";

type PaymentInstructions = {
  reference: string;
  amount: number;
  currency: string;
  expiresAt: string;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  clabe?: string;
  swift?: string;
  instructions?: string;
};

const METHOD_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  tarjeta: CreditCard,
  transferencia: Landmark,
  efectivo: Banknote,
};

/** Ids de métodos sin implementación aún (stub PaymentProvider). */
const COMING_SOON_METHODS = new Set(["tarjeta"]);

export function CheckoutDialog() {
  const checkoutOpen = useStore((s) => s.checkoutOpen);
  const setCheckoutOpen = useStore((s) => s.setCheckoutOpen);
  const cart = useStore((s) => s.cart);
  const clearCart = useStore((s) => s.clearCart);
  const s = useSettings();
  const accounts = usePaymentAccounts();
  const [phase, setPhase] = useState<Phase>("form");
  const [customer, setCustomer] = useState("");
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [method, setMethod] = useState("");
  const [payment, setPayment] = useState<PaymentInstructions | null>(null);
  const [hp, setHp] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const formStartedAt = useRef(Date.now());

  const activeMethods = s.payments.methods.filter((m) => m.active);
  const bank = s.payments.bank;
  const transferAccount = accounts[0];

  /* Prefill con la sesión activa, si existe */
  useEffect(() => {
    if (!checkoutOpen) return;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setCustomer((c) => c || d.user.name);
          setPhone((p) => p || d.user.phone || "");
        }
      })
      .catch(() => {});
  }, [checkoutOpen]);

  /* Método por defecto: el primero activo y disponible */
  useEffect(() => {
    if (!checkoutOpen) return;
    // Diferido a microtask (react-hooks/set-state-in-effect)
    void Promise.resolve().then(() => {
      setMethod((m) => {
        const current = activeMethods.find((a) => a.id === m);
        if (current && !COMING_SOON_METHODS.has(current.id)) return m;
        return (
          activeMethods.find((a) => !COMING_SOON_METHODS.has(a.id))?.id ?? ""
        );
      });
    });
  }, [checkoutOpen, s.payments.methods]);

  /* Reinicio del honeypot y del reloj anti-bot al abrir el diálogo */
  useEffect(() => {
    if (!checkoutOpen) return;
    // Diferido a microtask (react-hooks/set-state-in-effect): el reset
    // de estado del honeypot no necesita disparar cascada síncrona.
    void Promise.resolve().then(() => {
      setHp("");
      setTurnstileToken("");
      setPayment(null);
    });
    formStartedAt.current = Date.now();
    // Funnel: inicio de checkout (criterio analytics — GA4/Mixpanel)
    trackEvent("checkout_start", {
      items: cart.length,
      value: cart.reduce((a, i) => a + i.price * i.qty, 0),
    });
  }, [checkoutOpen]);

  const subtotal = cart.reduce((a, i) => a + i.price * i.qty, 0);
  /* Política de pago F&U: anticipo del 50% para confirmar la reserva,
   * el 50% restante se liquida al momento de la entrega personal. */
  const anticipo = depositAmount(subtotal);
  const restante = remainingAmount(subtotal);
  /* Snapshot del total al confirmar: la fase "done" muestra el desglose
   * después de vaciar el carrito (subtotal ya es 0). */
  const [confirmedTotal, setConfirmedTotal] = useState(0);
  const totalParaDesglose = confirmedTotal || subtotal;
  const anticipoFinal = depositAmount(totalParaDesglose);
  const restanteFinal = remainingAmount(totalParaDesglose);

  const close = () => {
    setCheckoutOpen(false);
    if (phase === "done") {
      setPhase("form");
      setCustomer("");
      setPhone("");
      setReference("");
      setMethod("");
      setPayment(null);
      setHp("");
      setConfirmedTotal(0);
      formStartedAt.current = Date.now();
    }
  };

  const submit = async () => {
    setError("");
    if (customer.trim().length < 2) {
      setError("Escribe tu nombre completo");
      return;
    }
    if (phone.trim().length < 8) {
      setError("Escribe un teléfono válido");
      return;
    }
    if (COMING_SOON_METHODS.has(method)) {
      setError("El pago con tarjeta estará disponible próximamente");
      return;
    }
    setPhase("sending");
    try {
      const res = await apiFetch("/api/orders", {
        method: "POST",
        body: {
          customer: customer.trim(),
          phone: phone.trim(),
          items: cart.map((i) => ({
            productId: i.productId,
            name: i.name,
            sizeLabel: i.sizeLabel,
            price: i.price,
            qty: i.qty,
          })),
          total: subtotal,
          paymentMethod:
            activeMethods.find((m) => m.id === method)?.label ?? "POR_CONFIRMAR",
          ...(method === "transferencia" && transferAccount
            ? { paymentMethodId: transferAccount.id }
            : {}),
          ...botFields(hp, formStartedAt.current),
          turnstileToken,
        },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Error al reservar");
      }
      setReference(data.reference);
      setPayment(data.payment ?? null);
      setConfirmedTotal(subtotal);
      setPhase("done");
      /* GA4 Enhanced Ecommerce: purchase con transaction_id — ANTES de
       * vaciar el carrito (los items se necesitan en el payload).
       * La BD first-party ya registró checkout_complete server-side. */
      trackPurchase(
        cart.map((i) => ({
          productId: i.productId,
          slug: i.slug,
          name: i.name,
          sizeLabel: i.sizeLabel,
          price: i.price,
          qty: i.qty,
        })),
        { transactionId: data.reference, value: subtotal }
      );
      clearCart();
      toast.success("Reserva confirmada", {
        description: `Pedido ${data.reference} por encargo`,
      });
    } catch (e) {
      setPhase("form");
      setError(
        e instanceof Error ? e.message : "No se pudo registrar la reserva"
      );
    }
  };

  const copyConcept = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Concepto copiado", { description: value });
    } catch {
      toast.error("No se pudo copiar el concepto");
    }
  };

  const isTransfer = method === "transferencia" && payment !== null;

  return (
    <Dialog open={checkoutOpen} onOpenChange={(v) => !v && close()}>
      <DialogContent className="rounded-[2rem] border-black/10 p-0 sm:max-w-md">
        <DialogTitle className="sr-only">Reservar por encargo</DialogTitle>
        <DialogDescription className="sr-only">
          Confirma tu reserva: cada fragancia original se gestiona por encargo en ~2 semanas
        </DialogDescription>

        <AnimatePresence mode="wait">
          {phase !== "done" ? (
            <motion.div
              key="form"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.3 }}
              className="fu-scroll max-h-[88vh] overflow-y-auto p-6 lg:p-7"
            >
              <p className="kicker text-[9px] text-gold-deep">
                Paso final · Por encargo
              </p>
              <h3 className="mt-2 font-serif text-3xl font-semibold text-ink">
                Reserva tu fragancia
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                Registramos tu pedido y reservamos tu fragancia con el anticipo
                del 50% — el resto se paga al entregar.{" "}
                <em>Lista en ~2 semanas · entrega personal.</em>
              </p>

              {/* Summary */}
              <div className="fu-scroll mt-5 max-h-36 space-y-1.5 overflow-y-auto rounded-2xl border border-ink/8 bg-pearl-deep/40 p-3.5">
                {cart.map((i) => (
                  <div
                    key={`${i.productId}-${i.sizeMl}`}
                    className="flex items-center justify-between text-[12.5px]"
                  >
                    <span className="text-ink/80">
                      {i.name}{" "}
                      <span className="text-muted-foreground">
                        · {i.sizeLabel} × {i.qty}
                      </span>
                    </span>
                    <span className="font-medium text-ink">
                      {formatMXN(i.price * i.qty)}
                    </span>
                  </div>
                ))}
                <div className="hairline my-1.5" />
                <div className="flex items-center justify-between">
                  <span className="font-serif text-[15px] italic text-ink">
                    Total <span className="text-[11px] not-italic text-muted-foreground">MXN</span>
                  </span>
                  <span className="font-serif text-lg font-semibold text-gold-deep">
                    {formatMXN(subtotal)}
                  </span>
                </div>
                {/* Desglose de pago: anticipo ahora, saldo al entregar */}
                <div className="mt-2 space-y-1 rounded-xl bg-white/70 p-2.5">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-medium text-ink">
                      Anticipo ({Math.round(DEPOSIT_RATE * 100)}%) — para reservar
                    </span>
                    <span className="font-semibold text-ink">
                      {formatMXN(anticipo)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="text-muted-foreground">
                      Restante — al momento de la entrega
                    </span>
                    <span className="text-muted-foreground">
                      {formatMXN(restante)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Fields */}
              <div className="mt-5 space-y-3">
                {/* Honeypot anti-bot: fuera de pantalla, no lo ve nadie humano */}
                <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
                  <label>
                    Sitio web (no llenar)
                    <input
                      tabIndex={-1}
                      autoComplete="off"
                      value={hp}
                      onChange={(e) => setHp(e.target.value)}
                    />
                  </label>
                </div>
                {/* AUDITORÍA A6 — labels visibles asociados con htmlFor */}
                <div>
                  <label
                    htmlFor="co-nombre"
                    className="mb-1.5 block pl-1 text-[11px] font-medium text-ink/70"
                  >
                    Nombre completo
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="co-nombre"
                      value={customer}
                      onChange={(e) => setCustomer(e.target.value)}
                      placeholder="Nombre completo"
                      className="h-12 rounded-full border-ink/15 bg-white pl-10 text-[14px]"
                      aria-label="Nombre completo"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="co-telefono"
                    className="mb-1.5 block pl-1 text-[11px] font-medium text-ink/70"
                  >
                    Teléfono / WhatsApp
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="co-telefono"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Teléfono / WhatsApp"
                      inputMode="tel"
                      className="h-12 rounded-full border-ink/15 bg-white pl-10 text-[14px]"
                      aria-label="Teléfono"
                    />
                  </div>
                </div>
                {error && (
                  <p className="text-[12px] font-medium text-destructive">
                    {error}
                  </p>
                )}
                <TurnstileWidget onToken={setTurnstileToken} />
              </div>

              {/* Forma de pago — selector radio */}
              {activeMethods.length > 0 && (
                <div className="mt-5" role="radiogroup" aria-label="Forma de pago">
                  <p className="kicker mb-2.5 text-[9px] text-muted-foreground">
                    Forma de pago
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {activeMethods.map((m) => {
                      const Icon = METHOD_ICON[m.id] ?? Wallet;
                      const comingSoon = COMING_SOON_METHODS.has(m.id);
                      const selected = method === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={comingSoon}
                          onClick={() => setMethod(m.id)}
                          className={cn(
                            "focusable relative flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-left transition-all duration-300",
                            selected
                              ? "border-gold bg-gold-soft/30 text-ink shadow-[0_10px_22px_-12px_rgba(184,153,104,0.8)]"
                              : "border-ink/12 bg-white text-ink/75 hover:border-gold/50",
                            comingSoon &&
                              "cursor-not-allowed opacity-55 hover:border-ink/12"
                          )}
                        >
                          <Icon className="h-4 w-4 shrink-0 text-gold-deep" />
                          <span className="min-w-0">
                            <span className="block truncate text-[12px] font-semibold">
                              {m.label.charAt(0).toUpperCase()}
                              {m.label.slice(1).toLowerCase()}
                            </span>
                            <span className="block truncate text-[10px] text-muted-foreground">
                              {comingSoon ? "Próximamente" : m.hint}
                            </span>
                          </span>
                          {comingSoon && (
                            <span className="absolute -top-2 right-2 rounded-full bg-ink px-2 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide text-pearl">
                              Pronto
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Datos bancarios para transferencia */}
                  {method === "transferencia" && (
                    <div className="mt-3 rounded-2xl border border-gold/35 bg-gold-soft/20 p-4">
                      <p className="flex items-center gap-2 text-[12px] font-semibold text-ink">
                        <Landmark className="h-4 w-4 text-gold-deep" />
                        Datos para tu transferencia
                      </p>
                      {(transferAccount?.bankName || bank.bank) && (
                        <p className="mt-2 text-[12.5px] text-ink/80">
                          <span className="text-muted-foreground">Banco:</span>{" "}
                          {transferAccount?.bankName || bank.bank}
                        </p>
                      )}
                      {(transferAccount?.accountHolder || bank.holder) && (
                        <p className="text-[12.5px] text-ink/80">
                          <span className="text-muted-foreground">Titular:</span>{" "}
                          {transferAccount?.accountHolder || bank.holder}
                        </p>
                      )}
                      {(transferAccount?.accountNumber || bank.account) && (
                        <p className="text-[12.5px] text-ink/80">
                          <span className="text-muted-foreground">Cuenta:</span>{" "}
                          <span className="font-mono">
                            {transferAccount?.accountNumber || bank.account}
                          </span>
                        </p>
                      )}
                      {(transferAccount?.clabe || bank.clabe) && (
                        <p className="text-[12.5px] text-ink/80">
                          <span className="text-muted-foreground">CLABE:</span>{" "}
                          <span className="font-mono">
                            {transferAccount?.clabe || bank.clabe}
                          </span>
                        </p>
                      )}
                      <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                        {transferAccount?.instructions || bank.instructions}
                      </p>
                      <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-gold-deep">
                        <Clock className="h-3.5 w-3.5" />
                        Transferir el anticipo ({formatMXN(anticipoFinal)}): al confirmar
                        generamos tu concepto FU-XXXXXX y tienes 72 h para subir
                        el comprobante. El resto se paga al entregar.
                      </p>
                    </div>
                  )}
                </div>
              )}

              <button
                onClick={submit}
                disabled={phase === "sending" || cart.length === 0 || COMING_SOON_METHODS.has(method)}
                className="focusable bg-gold-gradient mt-5 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
              >
                {phase === "sending" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Registrando…
                  </>
                ) : (
                  <>
                    <Clock className="h-4 w-4" />
                    Confirmar reserva · Anticipo {formatMXN(anticipo)}
                  </>
                )}
              </button>
              <p className="mt-3 text-center text-[11px] text-muted-foreground">
                Anticipo del 50% para reservar · el 50% restante se paga al
                entregar · Cancelación flexible antes de la preparación
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="done"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="fu-scroll max-h-[88vh] overflow-y-auto px-6 py-8 text-center"
            >
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{
                  type: "spring",
                  stiffness: 260,
                  damping: 18,
                  delay: 0.1,
                }}
                className="flex h-20 w-20 items-center justify-center rounded-full bg-gold-soft/50"
              >
                <CheckCircle2 className="h-10 w-10 text-gold-deep" />
              </motion.span>
              <h3 className="mt-5 font-serif text-3xl font-semibold text-ink">
                Reserva confirmada
              </h3>
              <p className="mt-2 font-mono text-[13px] tracking-[0.2em] text-gold-deep">
                {reference}
              </p>

              {isTransfer && payment ? (
                <>
                  <div className="mt-5 rounded-2xl border border-gold/35 bg-gold-soft/20 p-4 text-left">
                    <p className="flex items-center gap-2 text-[12px] font-semibold text-ink">
                      <Landmark className="h-4 w-4 text-gold-deep" />
                      Completa tu transferencia
                    </p>
                    <div className="mt-3 flex items-center justify-between rounded-xl bg-ink px-3.5 py-2.5">
                      <div className="text-left">
                        <p className="text-[9px] uppercase tracking-[0.2em] text-pearl/70">
                          Concepto exacto
                        </p>
                        <p className="font-mono text-[15px] font-semibold tracking-[0.18em] text-pearl">
                          {payment.reference}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyConcept(payment.reference)}
                        aria-label="Copiar concepto de transferencia"
                        className="focusable rounded-full bg-pearl/15 p-2 text-pearl transition-colors hover:bg-pearl/30"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 space-y-1 text-left text-[12.5px] text-ink/80">
                      <p>
                        <span className="text-muted-foreground">Anticipo (50%):</span>{" "}
                        <strong>{formatMXN(payment.amount)}</strong>
                      </p>
                      <p>
                        <span className="text-muted-foreground">Restante:</span>{" "}
                        {formatMXN(restanteFinal)} — se paga al momento de la entrega
                      </p>
                      {(payment.bankName || bank.bank) && (
                        <p>
                          <span className="text-muted-foreground">Banco:</span>{" "}
                          {payment.bankName || bank.bank}
                        </p>
                      )}
                      {(payment.accountHolder || bank.holder) && (
                        <p>
                          <span className="text-muted-foreground">Titular:</span>{" "}
                          {payment.accountHolder || bank.holder}
                        </p>
                      )}
                      {(payment.accountNumber || bank.account) && (
                        <p>
                          <span className="text-muted-foreground">Cuenta:</span>{" "}
                          <span className="font-mono">
                            {payment.accountNumber || bank.account}
                          </span>
                        </p>
                      )}
                      {(payment.clabe || bank.clabe) && (
                        <p>
                          <span className="text-muted-foreground">CLABE:</span>{" "}
                          <span className="font-mono">
                            {payment.clabe || bank.clabe}
                          </span>
                        </p>
                      )}
                      <p className="flex items-center gap-1.5 pt-1 text-[11.5px] font-medium text-gold-deep">
                        <Clock className="h-3.5 w-3.5" />
                        Sube tu comprobante antes del{" "}
                        {new Date(payment.expiresAt).toLocaleString("es-MX", {
                          day: "numeric",
                          month: "long",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        (72 h)
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <ComprobanteUpload
                      reference={reference}
                      phone={phone}
                      compact
                    />
                  </div>
                </>
              ) : (
                <p className="mt-4 max-w-[300px] text-[13px] leading-relaxed text-muted-foreground">
                  Tu pedido por encargo quedó registrado. Te contactaremos en
                  menos de 24 h para coordinar el anticipo (50%) y la entrega —
                  donde liquidas el 50% restante.{" "}
                  <strong className="font-medium text-ink">
                    Listo en ~2 semanas.
                  </strong>
                </p>
              )}

              <button
                onClick={close}
                className="focusable bg-gold-gradient mt-6 flex w-full items-center justify-center gap-2 rounded-full px-8 py-3.5 text-[13px] font-semibold text-ink transition-transform duration-300 hover:scale-105"
              >
                <Sparkles className="h-4 w-4" />
                {isTransfer ? "Listo, ya transferí" : "Perfecto, gracias"}
              </button>
              <p className="mt-2 text-center text-[10.5px] text-muted-foreground">
                También puedes subir el comprobante desde{" "}
                <a href="/cuenta" className="text-gold-deep underline underline-offset-2">
                  tu cuenta
                </a>
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}
