import Link from "next/link";

/**
 * 404 — página de error indexable correcta (robots noindex lo pone Next
 * automáticamente en 404). Diseño pearl F&U con rutas de escape.
 */
export default function NotFound() {
  return (
    <div className="fu-grain flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-pearl via-white to-pearl-deep/60 px-6 text-center">
      <p className="kicker text-[9px] text-gold-deep">Error 404</p>
      <h1 className="mt-4 font-serif text-5xl font-semibold text-ink md:text-6xl">
        Esta página no existe
      </h1>
      <p className="mt-5 max-w-md text-[14.5px] leading-relaxed text-muted-foreground">
        El aroma que buscabas se ha evaporado de esta dirección. Descubre las
        fragancias activas de la selección F&U o consulta tu pedido.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="focusable rounded-full bg-gold-gradient px-6 py-3 text-[13px] font-semibold text-ink shadow-[0_12px_28px_-12px_rgba(184,153,104,0.7)] transition-transform duration-300 hover:scale-[1.02]"
        >
          Ir a la tienda
        </Link>
        <Link
          href="/pedidos"
          className="focusable rounded-full border border-ink/12 bg-white/80 px-6 py-3 text-[13px] font-medium text-ink/75 transition-colors duration-300 hover:border-gold hover:text-gold-deep"
        >
          Consultar pedido
        </Link>
      </div>
    </div>
  );
}
