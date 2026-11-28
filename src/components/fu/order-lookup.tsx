"use client";

import { motion } from "framer-motion";
import { Clock, Loader2, PackageSearch, Phone, Tag } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatMXN } from "@/lib/types";

type OrderItem = { name: string; sizeLabel: string; price: number; qty: number };
type Order = {
  reference: string;
  customer: string;
  items: OrderItem[];
  total: number;
  status: string;
  createdAt: string;
};

const STATUS_LABEL: Record<string, string> = {
  POR_ENCARGO: "Por encargo",
  EN_TALLER: "En punto de entrega",
  LISTO: "Listo para recoger",
  ENTREGADO: "Entregado",
};
const STATUS_STEP: Record<string, number> = {
  POR_ENCARGO: 0,
  EN_TALLER: 1,
  LISTO: 2,
  ENTREGADO: 3,
};

export function OrderLookupView() {
  const [reference, setReference] = useState("");
  const [phone, setPhone] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setOrder(null);
    if (!reference.trim() || !phone.trim()) {
      setError("Escribe la referencia y el teléfono de tu reserva");
      return;
    }
    setSending(true);
    try {
      const res = await fetch(
        `/api/orders?reference=${encodeURIComponent(reference.trim())}&phone=${encodeURIComponent(phone.trim())}`
      );
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Error");
      setOrder(data.order);
      toast.success("Pedido encontrado");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo consultar el pedido"
      );
    } finally {
      setSending(false);
    }
  };

  const step = order ? (STATUS_STEP[order.status] ?? 0) : 0;

  return (
    <div className="fu-grain min-h-screen bg-gradient-to-b from-silver-soft/50 via-white to-pearl pb-24 pt-[104px]">
      <div className="mx-auto max-w-2xl px-4 sm:px-6">
        <p className="kicker text-[9px] text-gold-deep">Atención al cliente</p>
        <h1 className="mt-3 font-serif text-4xl font-semibold leading-tight text-ink md:text-5xl">
          Consulta tu{" "}
          <em className="text-gold-gradient not-italic">pedido</em>
        </h1>
        <p className="mt-3 max-w-lg text-[13.5px] leading-relaxed text-muted-foreground">
          Ingresa la referencia que recibiste al reservar (formato FU-XXXXXX)
          junto con el teléfono de la reserva para ver el estado de tu encargo.
        </p>

        <form
          onSubmit={submit}
          className="mt-8 rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur sm:p-7"
        >
          <div className="space-y-4">
            <label className="block">
              <span className="kicker mb-1.5 flex items-center gap-1.5 text-[9px] text-muted-foreground">
                <Tag className="h-3 w-3" /> Referencia
              </span>
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value.toUpperCase())}
                placeholder="FU-123456"
                aria-label="Referencia del pedido"
                className="focusable h-12 w-full rounded-full border border-ink/15 bg-white px-5 font-mono text-[14px] tracking-[0.12em] text-ink placeholder:font-sans placeholder:tracking-normal placeholder:text-muted-foreground/70 focus:border-gold"
              />
            </label>
            <label className="block">
              <span className="kicker mb-1.5 flex items-center gap-1.5 text-[9px] text-muted-foreground">
                <Phone className="h-3 w-3" /> Teléfono de la reserva
              </span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Teléfono / WhatsApp"
                inputMode="tel"
                aria-label="Teléfono de la reserva"
                className="focusable h-12 w-full rounded-full border border-ink/15 bg-white px-5 text-[14px] text-ink placeholder:text-muted-foreground/70 focus:border-gold"
              />
            </label>
          </div>
          {error && (
            <p className="mt-3 text-[12px] font-medium text-destructive">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={sending}
            className="focusable bg-gold-gradient mt-5 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full text-[14px] font-semibold text-ink shadow-[0_16px_36px_-14px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-60"
          >
            {sending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Buscando…
              </>
            ) : (
              <>
                <PackageSearch className="h-4 w-4" /> Consultar pedido
              </>
            )}
          </button>
        </form>

        {order && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="mt-6 rounded-[2rem] border border-ink/8 bg-white/85 p-6 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)] backdrop-blur sm:p-7"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[13px] font-semibold tracking-[0.18em] text-gold-deep">
                  {order.reference}
                </p>
                <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                  {order.customer} ·{" "}
                  {new Date(order.createdAt).toLocaleDateString("es-MX", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </p>
              </div>
              <span className="rounded-full bg-ink px-3.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-gold-soft">
                {STATUS_LABEL[order.status] ?? order.status}
              </span>
            </div>

            <div className="mt-5 flex items-center gap-1.5">
              {["Por encargo", "En punto de entrega", "Listo", "Entregado"].map(
                (s, i) => (
                  <div
                    key={s}
                    className="flex flex-1 flex-col items-center gap-1"
                  >
                    <span
                      className={cn(
                        "h-1.5 w-full rounded-full",
                        i <= step ? "bg-gold-gradient" : "bg-ink/10"
                      )}
                    />
                    <span
                      className={cn(
                        "text-[9.5px] tracking-wide",
                        i <= step
                          ? "font-medium text-gold-deep"
                          : "text-muted-foreground"
                      )}
                    >
                      {s}
                    </span>
                  </div>
                )
              )}
            </div>

            <div className="mt-5 space-y-1.5 border-t border-ink/8 pt-4">
              {order.items.map((it, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between text-[13px] text-ink/80"
                >
                  <span>
                    {it.name}{" "}
                    <span className="text-muted-foreground">
                      · {it.sizeLabel} × {it.qty}
                    </span>
                  </span>
                  <span className="font-medium">
                    {formatMXN(it.price * it.qty)}
                  </span>
                </div>
              ))}
              <div className="hairline my-2" />
              <div className="flex items-center justify-between">
                <span className="font-serif text-[15px] italic text-ink">
                  Total
                </span>
                <span className="font-serif text-lg font-semibold text-gold-deep">
                  {formatMXN(order.total)}
                </span>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-3 rounded-2xl border border-gold/30 bg-gold-soft/25 p-4">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-deep" />
              <p className="text-[12px] leading-relaxed text-ink/80">
                Tu fragancia se reserva por encargo con el anticipo del 50% y
                estará lista en ~2 semanas. El 50% restante se paga al momento
                de la entrega personal (recogida con cita) — <em>sin envíos</em>.
              </p>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}
