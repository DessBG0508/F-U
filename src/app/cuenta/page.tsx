import type { Metadata } from "next";
import { AccountView } from "@/components/fu/account-view";
import { SiteShell } from "@/components/fu/site-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mi cuenta",
  description:
    "Inicia sesión o crea tu cuenta F&U para seguir tus encargos, tu wishlist y recibir el boletín de F&U.",
  /* Página privada: sin indexación ni canonical (el contenido es por sesión). */
  robots: { index: false, follow: false },
};

export default function CuentaPage() {
  return (
    <SiteShell>
      <AccountView />
    </SiteShell>
  );
}
