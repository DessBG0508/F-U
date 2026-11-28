"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Search, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FAMILY_LABEL, formatMXN, type CatalogSearchHit } from "@/lib/types";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Búsqueda del catálogo (navbar). Llama a /api/search (insensible a
 * acentos; busca en nombre, familia, notas, ingredientes y descripción).
 * El backend es intercambiable (Meilisearch/Typesense/Algolia) vía
 * SearchBackend en src/lib/catalog.ts.
 */
export function NavbarSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CatalogSearchHit[]>([]);
  /* AUDITORÍA A7 — fallo de red visible con reintento (antes: catch
   * silencioso que mostraba "Sin resultados" falsos). */
  const [searchError, setSearchError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) {
      // Diferido a microtask (react-hooks/set-state-in-effect)
      void Promise.resolve().then(() => {
        setQ("");
        setHits([]);
        setSearchError(false);
      });
      return;
    }
    setTimeout(() => inputRef.current?.focus(), 60);
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    const query = q.trim();
    if (query.length < 2) {
      // Diferido a microtask (react-hooks/set-state-in-effect)
      void Promise.resolve().then(() => {
        setHits([]);
        setLoading(false);
        setSearchError(false);
      });
      return;
    }
    void Promise.resolve().then(() => setLoading(true));
    debounce.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`search ${res.status}`);
        const json = await res.json();
        if (json.ok) {
          setHits(json.hits as CatalogSearchHit[]);
          setSearchError(false);
        }
      } catch {
        setHits([]);
        setSearchError(true);
      } finally {
        setLoading(false);
      }
    }, 280);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [q, retryTick]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="Buscar fragancias"
        className="focusable flex h-10 w-10 items-center justify-center rounded-full text-ink/80 transition-all duration-300 hover:bg-white/80 hover:text-ink hover:shadow-sm"
      >
        <Search className="h-[18px] w-[18px]" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/40 px-4 pt-[12vh] backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: -16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.35, ease: EASE }}
              className="w-full max-w-xl overflow-hidden rounded-[1.75rem] border border-ink/10 bg-white shadow-[0_40px_90px_-30px_rgba(42,31,38,0.5)]"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label="Buscar en el catálogo"
            >
              {/* Input */}
              <div className="flex items-center gap-3 border-b border-ink/8 px-5 py-4">
                <Search className="h-4.5 w-4.5 shrink-0 text-gold-deep" />
                <input
                  ref={inputRef}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Bergamota, oud, cítrico, AURÉLIA…"
                  aria-label="Buscar fragancias"
                  className="focusable h-8 w-full rounded-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted-foreground/60"
                />
                {loading && <Loader2 className="h-4 w-4 animate-spin text-gold-deep" />}
                <button
                  onClick={() => setOpen(false)}
                  aria-label="Cerrar búsqueda"
                  className="focusable rounded-full p-1.5 text-ink/50 hover:bg-pearl hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Resultados */}
              <div className="fu-scroll max-h-[52vh] overflow-y-auto p-2">
                {q.trim().length < 2 ? (
                  <div className="px-4 py-8 text-center">
                    <p className="text-[13px] text-muted-foreground">
                      Busca por nombre, familia olfativa o ingrediente.
                    </p>
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      Atajo:{" "}
                      <kbd className="rounded border border-ink/15 bg-pearl px-1.5 py-0.5 font-mono text-[10px]">
                        ⌘K
                      </kbd>
                    </p>
                  </div>
                ) : searchError && !loading ? (
                  <div className="px-4 py-8 text-center">
                    <p className="text-[13px] text-ink">
                      No pudimos completar la búsqueda
                    </p>
                    <button
                      onClick={() => setRetryTick((t) => t + 1)}
                      className="focusable mt-3 h-9 rounded-full border border-ink/15 bg-white px-4 text-[12px] font-medium text-ink transition-colors hover:border-gold"
                    >
                      Reintentar
                    </button>
                  </div>
                ) : hits.length === 0 && !loading ? (
                  <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">
                    Sin resultados para “{q}” — prueba “cítrico” o “vainilla”.
                  </p>
                ) : (
                  hits.map((h) => (
                    <Link
                      key={h.id}
                      href={`/producto/${h.slug}`}
                      onClick={() => setOpen(false)}
                      className="group flex items-center gap-3.5 rounded-2xl px-3 py-2.5 transition-colors hover:bg-pearl-deep/50"
                    >
                      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-white">
                        <Image
                          src={h.image}
                          alt={h.name}
                          fill
                          sizes="56px"
                          className="object-contain p-1 mix-blend-multiply"
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="truncate font-serif text-[15px] font-semibold text-ink">
                            {h.name}
                          </span>
                          <span className="shrink-0 font-mono text-[10.5px] text-gold-deep">
                            desde {formatMXN(h.fromPrice)}
                          </span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="truncate">{h.subtitle}</span>
                          <span className="shrink-0 rounded-full border border-ink/10 bg-pearl px-2 py-0.5 text-[9.5px]">
                            {FAMILY_LABEL[h.family] ?? h.family}
                          </span>
                          <span className="shrink-0 text-[9.5px]">
                            {h.variants.map((v) => v.ml).join("·")} ml
                          </span>
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full border px-2 py-1 text-[9.5px] font-medium",
                          h.variants.some((v) => v.stock > 0)
                            ? "border-success-line bg-success-soft text-success"
                            : "border-destructive/30 bg-destructive/10 text-destructive"
                        )}
                      >
                        {h.variants.some((v) => v.stock > 0) ? "Stock" : "Agotado"}
                      </span>
                    </Link>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
