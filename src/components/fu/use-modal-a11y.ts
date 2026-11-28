"use client";

import { useEffect } from "react";

/**
 * AUDITORÍA A6 — accesibilidad de modales propios (fuera de Radix).
 *
 * Proporciona lo mismo que Radix Dialog para los overlays propios del
 * panel admin, sin reescribir 400 líneas de formulario:
 *  · Escape cierra el modal.
 *  · Focus trap: Tab / Shift+Tab ciclan dentro del contenedor.
 *  · Foco inicial en el primer elemento enfocable del panel.
 *  · Al desmontar, el foco vuelve al elemento que abrió el modal.
 */
export function useModalA11y(
  panelRef: React.RefObject<HTMLElement | null>,
  onClose: () => void,
  active: boolean = true
) {
  useEffect(() => {
    if (!active) return;

    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;

    /* Foco inicial: primer botón/input/enlace del panel. */
    const focusables = () => {
      if (!panel) return [] as HTMLElement[];
      return Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    };
    const first = focusables()[0];
    first?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "Tab" && panel) {
        const items = focusables();
        if (items.length === 0) return;
        const firstEl = items[0];
        const lastEl = items[items.length - 1];
        const activeEl = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (activeEl === firstEl || !panel.contains(activeEl)) {
            e.preventDefault();
            lastEl.focus();
          }
        } else if (activeEl === lastEl || !panel.contains(activeEl)) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };

    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      /* Devolver el foco al trigger que abrió el modal (si sigue en el DOM). */
      if (opener && document.contains(opener)) {
        opener.focus();
      }
    };
  }, [panelRef, onClose, active]);
}
