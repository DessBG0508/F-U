"use client";

import { useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { apiFetch, botFields } from "@/lib/api-client";
import { TurnstileWidget } from "@/components/fu/turnstile";

/**
 * /restablecer — fija una nueva contraseña con el token del email
 * (expira en 30 min, un solo uso). Página pública sin sesión.
 * El token se lee del searchParams en el estado inicial (cliente).
 * AUDITORÍA B12: honeypot + time-trap + Turnstile.
 */

/** Input de contraseña con ojo mostrar/ocultar — consistente con
 * /cuenta (PasswordField) y el cambio de contraseña (PasswordInput). */
function PasswordEyeField({
  id,
  value,
  onChange,
  label,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        minLength={12}
        aria-label={label}
        placeholder={placeholder}
        className="focusable h-11 w-full rounded-xl border border-ink/12 bg-white px-4 pr-11 text-[13px] text-ink"
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-pressed={show}
        className="focusable absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-pearl hover:text-gold-deep"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </span>
  );
}

export default function RestablecerPage() {
  const [token, setToken] = useState(
    () =>
      typeof window !== "undefined"
        ? (new URLSearchParams(window.location.search).get("token") ?? "")
        : ""
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<"form" | "sending" | "done">("form");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [hp, setHp] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const startedAt = useRef(Date.now());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Las contraseñas no coinciden");
      return;
    }
    setStatus("sending");
    try {
      const res = await apiFetch("/api/auth/reset-confirm", {
        method: "POST",
        body: {
          token,
          password,
          ...botFields(hp, startedAt.current),
          turnstileToken,
        },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "No se pudo actualizar la contraseña");
        setStatus("form");
        return;
      }
      setMessage(data.message ?? "Contraseña actualizada");
      setStatus("done");
    } catch {
      setError("Error de red — inténtalo de nuevo");
      setStatus("form");
    }
  };

  return (
    <div className="fu-grain flex min-h-screen items-center justify-center px-4 pb-20 pt-[120px]">
      <div className="w-full max-w-md rounded-[2rem] border border-ink/8 bg-white/90 p-8 shadow-[0_20px_50px_-30px_rgba(42,31,38,0.35)]">
        <p className="kicker text-[9px] text-gold-deep">cuenta · acceso</p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-ink">
          Restablecer <em className="text-gold-gradient not-italic">contraseña</em>
        </h1>

        {status === "done" ? (
          <div className="mt-6 space-y-4">
            <p className="text-[13.5px] leading-relaxed text-muted-foreground">{message}</p>
            <a
              href="/cuenta"
              className="focusable inline-flex h-11 items-center rounded-full bg-ink px-6 text-[13px] font-semibold text-pearl"
            >
              Iniciar sesión
            </a>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {/* AUDITORÍA B12 — honeypot invisible */}
            <input
              type="text"
              name="hp"
              value={hp}
              onChange={(e) => setHp(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-ink/70" htmlFor="token">
                Token del correo
              </label>
              <input
                id="token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
                className="focusable h-11 w-full rounded-xl border border-ink/12 bg-white px-4 text-[13px] text-ink"
                placeholder="Pega el token del enlace"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-ink/70" htmlFor="pw">
                Nueva contraseña
              </label>
              <PasswordEyeField
                id="pw"
                value={password}
                onChange={setPassword}
                label="Nueva contraseña"
                placeholder="Mínimo 12 caracteres"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-ink/70" htmlFor="pw2">
                Repite la contraseña
              </label>
              <PasswordEyeField
                id="pw2"
                value={confirm}
                onChange={setConfirm}
                label="Repite la contraseña"
              />
            </div>
            {error ? <p className="text-[12.5px] text-destructive">{error}</p> : null}
            <TurnstileWidget onToken={setTurnstileToken} />
            <button
              type="submit"
              disabled={status === "sending"}
              className="focusable h-11 w-full rounded-full bg-ink text-[13px] font-semibold text-pearl disabled:opacity-60"
            >
              {status === "sending" ? "Actualizando…" : "Guardar nueva contraseña"}
            </button>
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
              ¿No tienes token? Solicita el enlace desde{" "}
              <a href="/cuenta" className="text-gold-deep underline">tu cuenta</a> o escríbenos a atencion@fuperfumes.com.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
