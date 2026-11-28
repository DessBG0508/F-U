"use client";

import { Eye, EyeOff, Lock, Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";

/**
 * Formulario de cambio de contraseña (compartido por clientes y admin).
 * Aplica la política fuerte en cliente (aviso) y el servidor la impone.
 */

const inputCls =
  "focusable h-11 w-full rounded-full border border-ink/15 bg-white pl-4 pr-11 text-[13px] text-ink placeholder:text-muted-foreground/70 focus:border-gold";

/** Input de contraseña con ojo para mostrar/ocultar el texto. */
function PasswordInput({
  value,
  onChange,
  label,
  autoComplete,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  autoComplete?: string;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type={show ? "text" : "password"}
        required
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-label={label}
        className={inputCls}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
        aria-pressed={show}
        className="focusable absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-pearl hover:text-gold-deep"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </span>
  );
}

export function PasswordChangeForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (next.length < 12) {
      setError("La nueva contraseña necesita al menos 12 caracteres");
      return;
    }
    if (!/[A-Z]/.test(next) || !/[0-9]/.test(next) || !/[^A-Za-z0-9]/.test(next)) {
      setError("Incluye mayúscula, número y símbolo en la nueva contraseña");
      return;
    }
    if (next !== repeat) {
      setError("Las contraseñas nuevas no coinciden");
      return;
    }
    setSending(true);
    try {
      const res = await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: { currentPassword: current, newPassword: next },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Error");
      setCurrent("");
      setNext("");
      setRepeat("");
      toast.success("Contraseña actualizada correctamente");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al cambiar la contraseña";
      setError(msg);
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="kicker mb-1 block text-[9px] text-muted-foreground">
          Contraseña actual
        </span>
        <PasswordInput
          value={current}
          onChange={setCurrent}
          label="Contraseña actual"
          autoComplete="current-password"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="kicker mb-1 block text-[9px] text-muted-foreground">
            Nueva contraseña
          </span>
          <PasswordInput
            value={next}
            onChange={setNext}
            label="Nueva contraseña"
            autoComplete="new-password"
            placeholder="12+ caracteres"
          />
        </label>
        <label className="block">
          <span className="kicker mb-1 block text-[9px] text-muted-foreground">
            Repetir nueva contraseña
          </span>
          <PasswordInput
            value={repeat}
            onChange={setRepeat}
            label="Repetir nueva contraseña"
            autoComplete="new-password"
          />
        </label>
      </div>
      <p className="text-[10.5px] leading-relaxed text-muted-foreground">
        Mínimo 12 caracteres con mayúscula, número y símbolo. Comprobamos que
        no aparezca en filtraciones públicas (HaveIBeenPwned) — tu contraseña
        nunca sale de este sitio completa.
      </p>
      {error && (
        <p className="text-[12px] font-medium text-destructive">{error}</p>
      )}
      <button
        type="submit"
        disabled={sending}
        className="focusable inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 bg-white px-5 text-[12.5px] font-semibold text-ink transition-colors hover:border-gold hover:text-gold-deep disabled:opacity-60"
      >
        {sending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-gold-deep" /> Guardando…
          </>
        ) : (
          <>
            <Lock className="h-4 w-4 text-gold-deep" /> Actualizar contraseña
          </>
        )}
      </button>
      <p className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5 text-gold-deep" />
        El cambio queda registrado en la bitácora de seguridad.
      </p>
    </form>
  );
}
