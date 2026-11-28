"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/**
 * Banner de consentimiento GRANULAR de cookies (LFPDPPP Art. 24 /
 * GDPR Art. 7): esenciales (siempre activas, base legal), analíticas y
 * marketing OPT-IN explícito. Cada decisión se registra en el log
 * inmutable vía POST /api/consent (IP + user-agent + versión del aviso)
 * y se persiste en localStorage.
 */

export type CookieConsentValue = {
  essential: true;
  analytics: boolean;
  marketing: boolean;
  at: string;
};

const KEY = "fu-cookies-consent-v2";

export function readCookieConsent(): CookieConsentValue | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CookieConsentValue;
    if (typeof parsed.analytics !== "boolean" || typeof parsed.marketing !== "boolean") {
      return null;
    }
    return { ...parsed, essential: true };
  } catch {
    return null;
  }
}

function persist(value: CookieConsentValue): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* storage bloqueado */
  }
  // Log inmutable de consentimiento (con sesión o anónimo). apiFetch añade
  // la cabecera CSRF automáticamente; si falla el log, la decisión local
  // sigue siendo válida y se reintentará en la siguiente decisión.
  apiFetch("/api/consent", {
    method: "POST",
    body: {
      essential: true,
      analytics: value.analytics,
      marketing: value.marketing,
    },
  }).catch(() => {});
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
  hint,
}: {
  checked: boolean;
  onChange?: (v: boolean) => void;
  disabled?: boolean;
  label: string;
  hint: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-ink/8 bg-pearl-deep/40 px-4 py-3">
      <div className="min-w-0">
        <p className="text-[12.5px] font-semibold text-ink">{label}</p>
        <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
          {hint}
        </p>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors",
          checked ? "border-transparent bg-ink" : "border-ink/20 bg-white",
          disabled && "cursor-not-allowed opacity-60"
        )}
      >
        <span
          className={cn(
            "absolute top-[2px] h-[18px] w-[18px] rounded-full shadow transition-all",
            checked ? "left-[24px] bg-pearl" : "left-[2px] bg-ink/70"
          )}
        />
      </button>
    </div>
  );
}

export function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [configuring, setConfiguring] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    try {
      const existing = readCookieConsent();
      if (!existing) {
        const t = setTimeout(() => setVisible(true), 1400);
        return () => clearTimeout(t);
      }
      // Hidrata la decisión previa (fuera del render, sin cascada).
      const t = setTimeout(() => {
        setAnalytics(existing.analytics);
        setMarketing(existing.marketing);
      }, 0);
      return () => clearTimeout(t);
    } catch {
      /* storage bloqueado — no mostramos banner */
    }
  }, []);

  const decide = (v: Omit<CookieConsentValue, "essential" | "at">) => {
    persist({ essential: true, at: new Date().toISOString(), ...v });
    setVisible(false);
    setConfiguring(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 60 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          role="dialog"
          aria-label="Preferencias de cookies"
          className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-2xl rounded-[1.75rem] border border-ink/10 bg-white/95 p-5 shadow-[0_30px_70px_-25px_rgba(42,31,38,0.5)] backdrop-blur lg:inset-x-6"
        >
          {!configuring ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex-1">
                <p className="font-serif text-[17px] font-semibold italic text-ink">
                  Respetamos tu privacidad
                </p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                  Las cookies <strong>esenciales</strong> (sesión y carrito)
                  siempre están activas. Las <strong>analíticas</strong> y{" "}
                  <strong>marketing</strong> son opcionales — puedes rechazarlas
                  sin perder acceso. Más detalles en nuestra{" "}
                  <Link
                    href="/legal/cookies"
                    className="font-medium text-gold-deep underline underline-offset-4"
                  >
                    Política de Cookies
                  </Link>{" "}
                  y el{" "}
                  <Link
                    href="/legal/privacidad"
                    className="font-medium text-gold-deep underline underline-offset-4"
                  >
                    Aviso de Privacidad
                  </Link>
                  .
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-2">
                <button
                  onClick={() => decide({ analytics: true, marketing: true })}
                  className="focusable bg-gold-gradient h-11 rounded-full px-5 text-[12.5px] font-semibold text-ink shadow-[0_10px_24px_-10px_rgba(184,153,104,0.8)] transition-transform duration-300 hover:scale-[1.03]"
                >
                  Aceptar todas
                </button>
                <button
                  onClick={() => decide({ analytics: false, marketing: false })}
                  className="focusable h-11 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
                >
                  Rechazar no esenciales
                </button>
                <button
                  onClick={() => setConfiguring(true)}
                  className="focusable h-9 text-[11.5px] font-medium text-ink/70 underline underline-offset-4 transition-colors hover:text-gold-deep"
                >
                  Configurar
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between">
                <p className="font-serif text-[17px] font-semibold italic text-ink">
                  Tu elección, cookie por cookie
                </p>
                <button
                  onClick={() => setConfiguring(false)}
                  aria-label="Volver"
                  className="focusable text-[12px] text-ink/60 hover:text-ink"
                >
                  Volver
                </button>
              </div>
              <div className="mt-4 space-y-2">
                <Toggle
                  checked
                  disabled
                  label="Esenciales"
                  hint="Sesión (fu_session) y carrito — necesarias para que la tienda funcione. No contienen datos personales legibles."
                />
                <Toggle
                  checked={analytics}
                  onChange={setAnalytics}
                  label="Analíticas"
                  hint="Nos ayudan a entender cómo descubres las fragancias (páginas vistas). Sin identificación personal."
                />
                <Toggle
                  checked={marketing}
                  onChange={setMarketing}
                  label="Marketing"
                  hint="Promociones de F&U y medición de campañas. Se desactiva también el seguimiento del boletín."
                />
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  onClick={() => decide({ analytics: false, marketing: false })}
                  className="focusable h-11 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-medium text-ink transition-colors hover:border-gold"
                >
                  Guardar rechazo
                </button>
                <button
                  onClick={() => decide({ analytics, marketing })}
                  className="focusable h-11 rounded-full bg-ink px-5 text-[12.5px] font-semibold text-pearl transition-opacity hover:opacity-85"
                >
                  Guardar preferencias
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
