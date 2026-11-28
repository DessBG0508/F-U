"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  Loader2,
  Pencil,
  ShieldCheck,
  UserX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

/**
 * Panel de derechos ARCO (LFPDPPP Art. 27-28 / GDPR 15-17) para /cuenta:
 *  · Acceso     → descarga JSON de todos los datos personales
 *  · Rectificar → corrige nombre / teléfono / correo
 *  · Oponerse   → opt-out de marketing
 *  · Cancelar   → baja de cuenta (soft delete 90 días + confirmación email)
 */

type Props = {
  name: string;
  email: string;
  phone: string | null;
  /** Cuentas de dirección: sin cancelación self-service. */
  canCancel?: boolean;
};

export function PrivacyPanel({ name, email, phone, canCancel = true }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name, phone: phone ?? "", email });
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const downloadData = async () => {
    setBusy("access");
    try {
      const res = await fetch("/api/privacy/access", { cache: "no-store" });
      if (!res.ok) throw new Error("No se pudo exportar");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fu-perfumes-datos-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Tus datos se descargaron en JSON");
    } catch {
      toast.error("No se pudo exportar tus datos");
    } finally {
      setBusy(null);
    }
  };

  const rectify = async () => {
    setBusy("rectify");
    try {
      const res = await apiFetch("/api/privacy/rectify", {
        method: "POST",
        body: {
          name: form.name,
          phone: form.phone || null,
          email: form.email,
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success("Datos rectificados correctamente");
      setEditing(false);
      window.location.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al rectificar");
    } finally {
      setBusy(null);
    }
  };

  const oppose = async () => {
    setBusy("oppose");
    try {
      const res = await apiFetch("/api/privacy/oppose", {
        method: "POST",
        body: { marketing: false, newsletter: false },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success("Oposición registrada — no recibirás marketing");
    } catch {
      toast.error("No se pudo registrar tu oposición");
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    setBusy("cancel");
    try {
      const res = await apiFetch("/api/privacy/cancel", {
        method: "POST",
        body: { confirm: true, motivo: cancelReason || undefined },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Error");
      toast.success(json.message ?? "Cuenta cancelada");
      router.push("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al cancelar");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-6 border-t border-ink/8 pt-5">
      <p className="kicker mb-1 text-[9px] text-muted-foreground">
        Privacidad · derechos ARCO (LFPDPPP)
      </p>
      <p className="mb-4 text-[11.5px] leading-relaxed text-muted-foreground">
        Accede, rectifica, cancela u opóntete — respondidas en menos de 72 h.
        Detalles en el{" "}
        <a href="/legal/privacidad" className="font-medium text-gold-deep underline underline-offset-4">
          Aviso de Privacidad
        </a>
        .
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          onClick={downloadData}
          disabled={busy === "access"}
          className="focusable inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-ink/15 bg-white px-4 text-[12px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep disabled:opacity-60"
        >
          {busy === "access" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          Descargar mis datos (JSON)
        </button>

        <button
          onClick={() => setEditing((v) => !v)}
          className="focusable inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-ink/15 bg-white px-4 text-[12px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep"
        >
          {editing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
          {editing ? "Cancelar" : "Rectificar mis datos"}
        </button>

        <button
          onClick={oppose}
          disabled={busy === "oppose"}
          className="focusable inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-ink/15 bg-white px-4 text-[12px] font-medium text-ink transition-colors hover:border-gold hover:text-gold-deep disabled:opacity-60"
        >
          {busy === "oppose" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )}
          Oponerme al marketing
        </button>

        {canCancel && (
          <button
            onClick={() => setConfirmCancel((v) => !v)}
            className={cn(
              "focusable inline-flex h-10 items-center justify-center gap-1.5 rounded-full border px-4 text-[12px] font-medium transition-colors",
              confirmCancel
                ? "border-destructive bg-destructive/5 text-destructive"
                : "border-ink/15 bg-white text-ink hover:border-destructive hover:text-destructive"
            )}
          >
            {confirmCancel ? <X className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
            {confirmCancel ? "Cancelar acción" : "Cancelar mi cuenta"}
          </button>
        )}
      </div>

      {editing && (
        <div className="mt-4 grid gap-2.5 rounded-2xl border border-gold/30 bg-pearl-deep/40 p-4">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Nombre completo"
            aria-label="Nombre rectificado"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="Teléfono"
            aria-label="Teléfono rectificado"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <input
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="Correo electrónico"
            type="email"
            aria-label="Correo rectificado"
            className="focusable h-11 rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <button
            onClick={rectify}
            disabled={busy === "rectify"}
            className="focusable inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[13px] font-semibold text-pearl disabled:opacity-60"
          >
            {busy === "rectify" && <Loader2 className="h-4 w-4 animate-spin" />}
            Guardar rectificación
          </button>
        </div>
      )}

      {confirmCancel && (
        <div className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-[12.5px] leading-relaxed text-ink/80">
            Tu cuenta se desactiva <strong>de inmediato</strong> y recibirás la
            confirmación por correo. Tus datos quedan bloqueados
            <strong> 90 días</strong> (por si te retractas) y después se
            anonimizan de forma definitiva. Los encargos en proceso se atienden
            hasta su entrega.
          </p>
          <input
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Motivo (opcional — nos ayuda a mejorar)"
            aria-label="Motivo de cancelación"
            className="focusable mt-3 h-11 w-full rounded-xl border border-ink/15 bg-white px-3.5 text-[13px] text-ink"
          />
          <button
            onClick={cancel}
            disabled={busy === "cancel"}
            className="focusable mt-3 inline-flex h-11 items-center gap-2 rounded-full border border-destructive bg-destructive px-6 text-[13px] font-semibold text-white disabled:opacity-60"
          >
            {busy === "cancel" && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirmar cancelación definitiva
          </button>
        </div>
      )}
    </div>
  );
}
