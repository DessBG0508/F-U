"use client";

import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/* ---------- Campos de formulario compartidos del panel admin ---------- */

export function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="focusable h-11 w-full rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink placeholder:text-muted-foreground/60 focus:border-gold"
      />
    </label>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
        {label}
      </span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        className="focusable w-full rounded-xl border border-ink/15 bg-white px-3.5 py-2.5 text-[13px] leading-relaxed text-ink placeholder:text-muted-foreground/60 focus:border-gold"
      />
    </label>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="focusable h-11 w-full cursor-pointer rounded-xl border border-ink/15 bg-white px-3 text-[13px] font-medium text-ink"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ToggleField({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      className={cn(
        "focusable flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all duration-300",
        checked
          ? "border-gold bg-gold-soft/25"
          : "border-ink/12 bg-white hover:border-gold/40"
      )}
    >
      <span>
        <span className="block text-[12.5px] font-medium text-ink">
          {label}
        </span>
        {hint && (
          <span className="block text-[10px] text-muted-foreground">{hint}</span>
        )}
      </span>
      <span
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors duration-300",
          checked ? "bg-gold-deep" : "bg-ink/20"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all duration-300",
            checked ? "left-[18px]" : "left-0.5"
          )}
        />
      </span>
    </button>
  );
}

/** Campo de imagen: previsualización + URL manual + subida de archivo. */
export function ImageField({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      /* AUDITORÍA CSRF — el proxy exige doble envío en TODAS las mutantes
       * de /api/*. Se lee la cookie legible fu_csrf y se envía como
       * cabecera x-csrf-token; si el token caducó (403 CSRF) se renueva
       * con GET /api/auth/csrf y se reintenta UNA vez (misma política que
       * apiFetch, adaptada a FormData). */
      const readToken = () => {
        const match = document.cookie
          .split(";")
          .map((c) => c.trim())
          .find((c) => c.startsWith("fu_csrf="));
        return match ? decodeURIComponent(match.slice(8)) : "";
      };
      let token = readToken();
      if (!token) {
        await fetch("/api/auth/csrf", { cache: "no-store" });
        token = readToken();
      }
      let res = await fetch("/api/admin/upload", {
        method: "POST",
        headers: { "x-csrf-token": token },
        body: form,
      });
      if (res.status === 403) {
        const retry = (await res.clone().json().catch(() => null)) as
          | { error?: string }
          | null;
        if (retry?.error === "CSRF") {
          await fetch("/api/auth/csrf", { cache: "no-store" });
          res = await fetch("/api/admin/upload", {
            method: "POST",
            headers: { "x-csrf-token": readToken() },
            body: form,
          });
        }
      }
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Error al subir");
      }
      onChange(json.url);
      toast.success("Imagen subida");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo subir");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={cn("block", className)}>
      <span className="kicker mb-1.5 block text-[9px] text-muted-foreground">
        {label}
      </span>
      <div className="flex items-start gap-3">
        <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-pearl">
          {value ? (
            <Image
              src={value}
              alt={label}
              fill
              sizes="64px"
              className="object-contain p-1"
              unoptimized
            />
          ) : null}
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="/ruta/imagen.jpg o https://…"
            className="focusable h-10 w-full rounded-xl border border-ink/15 bg-white px-3 text-[12px] text-ink placeholder:text-muted-foreground/60 focus:border-gold"
          />
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="focusable inline-flex h-9 items-center gap-2 rounded-full border border-ink/15 bg-white px-4 text-[12px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {uploading ? "Subiendo…" : "Subir imagen"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Editor de lista de strings (una por línea). */
export function LinesField({
  label,
  items,
  onChange,
  hint,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  hint?: string;
}) {
  return (
    <TextAreaField
      label={label}
      value={items.join("\n")}
      onChange={(v) =>
        onChange(
          v
            .split("\n")
            .map((l) => l.trim())
            .filter((l) => l.length > 0)
        )
      }
      rows={Math.max(3, items.length + 1)}
      placeholder={hint}
    />
  );
}

/** Botón de acción principal del panel. */
export function SaveButton({
  onClick,
  saving,
  label = "Guardar cambios",
}: {
  onClick: () => void;
  saving: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={saving}
      className="focusable bg-gold-gradient inline-flex h-11 items-center gap-2 rounded-full px-6 text-[13px] font-semibold text-ink shadow-[0_14px_30px_-12px_rgba(184,153,104,0.8)] transition-transform duration-300 hover:scale-[1.02] disabled:opacity-60"
    >
      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
      {saving ? "Guardando…" : label}
    </button>
  );
}

export function RemoveButton({ onClick, label }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ?? "Eliminar"}
      className="focusable flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ink/12 bg-white text-ink/50 transition-colors hover:border-destructive/50 hover:text-destructive"
    >
      <Trash2 className="h-4 w-4" />
    </button>
  );
}
