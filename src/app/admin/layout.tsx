import type { Metadata } from "next";

/**
 * Layout de /admin — NOINDEX + NOFOLLOW para todo el panel.
 * (Además de la regla Disallow: /admin de robots.txt, el meta robots
 * evita que el panel entre al índice si alguien enlaza el URL.)
 */
export const metadata: Metadata = {
  title: "Panel de administración",
  robots: { index: false, follow: false },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
