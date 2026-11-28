import type { Metadata } from "next";

/**
 * Layout de /restablecer — metadata noindex (página con token privado,
 * nunca debe aparecer en resultados de búsqueda).
 */
export const metadata: Metadata = {
  title: "Restablecer contraseña",
  robots: { index: false, follow: false },
};

export default function RestablecerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
