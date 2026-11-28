"use client";

import { Component } from "react";

/* =====================================================================
 * AISLAMIENTO DE FALLOS EN OVERLAYS
 * Un error de render dentro de un overlay (carrito, wishlist, modal de
 * producto, checkout) NO debe tumbar la página entera: queda contenido
 * aquí y la tienda sigue usable. En desarrollo el error también se
 * imprime en consola para diagnosticarlo.
 * ===================================================================== */

type Props = { children: React.ReactNode };
type State = { failed: boolean };

export class OverlayBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    if (process.env.NODE_ENV !== "production") {
      console.error("[overlay] error contenido:", error);
    }
  }

  render(): React.ReactNode {
    if (this.state.failed) return null; // el overlay simplemente no abre
    return this.props.children;
  }
}
