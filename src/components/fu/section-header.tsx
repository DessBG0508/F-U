"use client";

import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function SectionHeader({
  index,
  title,
  sub,
  actionLabel,
  onAction,
  tone = "light",
  className,
}: {
  index: string;
  title: string;
  sub?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: "light" | "dark";
  className?: string;
}) {
  const dark = tone === "dark";
  /* Entrada con animación CSS (fu-reveal): visible sin esperar hidratación. */
  return (
    <div
      className={cn(
        "fu-reveal flex flex-col gap-5",
        className
      )}
    >
      <div className="flex items-center gap-4">
        <span
          className={cn(
            "font-mono text-[11px] tracking-[0.3em]",
            dark ? "text-gold-bright/80" : "text-gold-deep"
          )}
        >
          {index}
        </span>
        <span
          className={cn(
            "h-px w-14",
            dark ? "bg-gold-bright/40" : "bg-gold/50"
          )}
        />
        <span
          className={cn(
            "kicker",
            dark ? "text-pearl/60" : "text-muted-foreground"
          )}
        >
          F&U · Colección
        </span>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            className={cn(
              "font-serif text-4xl leading-[1.05] md:text-5xl",
              dark ? "text-pearl" : "text-ink"
            )}
          >
            {title}
          </h2>
          {sub && (
            <p
              className={cn(
                "mt-3 max-w-xl text-sm leading-relaxed md:text-[15px]",
                dark ? "text-pearl/60" : "text-muted-foreground"
              )}
            >
              {sub}
            </p>
          )}
        </div>
        {actionLabel && onAction && (
          <button
            onClick={onAction}
            className={cn(
              "focusable group flex items-center gap-2 rounded-full border px-5 py-2.5 text-[13px] font-medium transition-all duration-300",
              dark
                ? "border-pearl/25 text-pearl hover:border-gold-bright hover:text-gold-bright"
                : "border-ink/15 text-ink hover:border-gold hover:text-gold-deep hover:bg-gold-soft/30"
            )}
          >
            {actionLabel}
            <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
          </button>
        )}
      </div>
    </div>
  );
}
