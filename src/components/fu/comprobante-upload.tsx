"use client";

import { useRef, useState } from "react";
import { CheckCircle2, FileText, ImagePlus, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { MAX_COMPROBANTE_MB } from "@/lib/payments/constants";

/**
 * Subida de comprobante de transferencia (imagen/PDF ≤ 5MB).
 *
 * · Las imágenes se comprimen en el navegador (máx 1600px, JPEG 85%)
 *   para que el data URL sea ligero antes de llegar al servidor.
 * · El servidor valida MIME + tamaño y comprueba la propiedad del pedido.
 */

type Phase = "idle" | "reading" | "uploading" | "done";

const MAX_BYTES = MAX_COMPROBANTE_MB * 1024 * 1024;

async function fileToCompressedDataUrl(file: File): Promise<string> {
  if (file.type === "application/pdf" || file.type === "image/webp") {
    if (file.size > MAX_BYTES) {
      throw new Error(`El archivo supera ${MAX_COMPROBANTE_MB} MB`);
    }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("No se pudo leer el archivo"));
      reader.readAsDataURL(file);
    });
  }

  /* Imagen raster → canvas: reescala y comprime */
  const bitmap = await createImageBitmap(file).catch(
    () => null as ImageBitmap | null
  );
  if (!bitmap) throw new Error("No se pudo leer la imagen");
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  /* Si aún pesa demasiado, segunda pasada más agresiva */
  if (dataUrl.length > MAX_BYTES * 1.35) {
    dataUrl = canvas.toDataURL("image/jpeg", 0.6);
  }
  if (dataUrl.length > MAX_BYTES * 1.4) {
    throw new Error(`El archivo supera ${MAX_COMPROBANTE_MB} MB incluso comprimido`);
  }
  return dataUrl;
}

export function ComprobanteUpload({
  reference,
  phone,
  onUploaded,
  className,
  compact = false,
}: {
  reference: string;
  phone?: string;
  onUploaded?: () => void;
  className?: string;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileLabel, setFileLabel] = useState("");
  const [error, setError] = useState("");

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");

    if (
      !["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(file.type)
    ) {
      setError("Formato no permitido: usa imagen (JPG/PNG/WebP) o PDF");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(`El archivo supera ${MAX_COMPROBANTE_MB} MB`);
      return;
    }

    setFileLabel(file.name);
    setPhase("reading");
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      setPhase("uploading");
      const res = await apiFetch("/api/payments/upload", {
        method: "POST",
        body: {
          reference,
          ...(phone ? { phone } : {}),
          comprobante: dataUrl,
          comprobanteName: file.name,
          comprobanteType: file.type === "application/pdf" ? "application/pdf" : "image/jpeg",
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "No se pudo subir el comprobante");
      }
      setPhase("done");
      toast.success("Comprobante enviado", {
        description: `Pago ${json.payment.reference} · lo validaremos personalmente`,
      });
      onUploaded?.();
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : "No se pudo subir el comprobante");
    }
  };

  const busy = phase === "reading" || phase === "uploading";

  if (phase === "done") {
    return (
      <div
        className={cn(
          "flex items-center gap-2.5 rounded-2xl border border-success-line bg-success-soft/70 px-4 py-3",
          className
        )}
      >
        <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-success" />
        <p className="text-[12.5px] font-medium text-[#3d5c37]">
          Comprobante enviado — lo validaremos personalmente
        </p>
        <button
          type="button"
          onClick={() => {
            setPhase("idle");
            setFileLabel("");
          }}
          className="focusable ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-ink/60 underline underline-offset-2 hover:text-gold-deep"
        >
          <RefreshCw className="h-3 w-3" /> Reemplazar
        </button>
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
        aria-label="Comprobante de transferencia"
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className={cn(
          "focusable flex w-full items-center justify-center gap-2.5 rounded-full border border-gold/50 bg-white px-5 text-[13px] font-semibold text-ink transition-all duration-300 hover:border-gold hover:bg-gold-soft/20 disabled:opacity-60",
          compact ? "h-11" : "h-[52px]"
        )}
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-gold-deep" />
            {phase === "reading" ? "Preparando archivo…" : "Subiendo…"}
          </>
        ) : fileLabel ? (
          <>
            <RefreshCw className="h-4 w-4 text-gold-deep" />
            <span className="max-w-[220px] truncate">{fileLabel}</span>
            · volver a elegir
          </>
        ) : (
          <>
            <ImagePlus className="h-4 w-4 text-gold-deep" />
            Subir comprobante (imagen o PDF · má {MAX_COMPROBANTE_MB} MB)
          </>
        )}
      </button>
      {fileLabel && !busy && (
        <p className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
          <FileText className="h-3 w-3" /> {fileLabel}
        </p>
      )}
      {error && (
        <p className="text-[12px] font-medium text-destructive">{error}</p>
      )}
    </div>
  );
}
