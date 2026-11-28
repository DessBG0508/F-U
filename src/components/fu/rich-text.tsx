"use client";

import { cn } from "@/lib/utils";
import { sanitizeRichText } from "@/lib/sanitize";

/**
 * Bloque de texto enriquecido editable desde el CMS.
 * El saneado (DOMPurify, allowlist estricta) vive en src/lib/sanitize.ts
 * — AUDITORÍA B14: se aplica al renderizar Y al guardar.
 * El estilo tipográfico vive en la clase `.fu-prose` (globals.css).
 */
export function RichText({
  html,
  className,
}: {
  html: string;
  className?: string;
}) {
  return (
    <div
      className={cn("fu-prose", className)}
      dangerouslySetInnerHTML={{ __html: sanitizeRichText(html) }}
    />
  );
}
