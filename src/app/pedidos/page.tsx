import type { Metadata } from "next";
import { OrderLookupView } from "@/components/fu/order-lookup";
import { SiteShell } from "@/components/fu/site-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Consulta tu pedido",
  description:
    "Consulta el estado de tu encargo F&U con tu referencia FU-XXXXXX y el teléfono de la reserva.",
  /* Utilidad privada (referencia + teléfono): sin indexación. */
  robots: { index: false, follow: false },
};

export default function PedidosPage() {
  return (
    <SiteShell>
      <OrderLookupView />
    </SiteShell>
  );
}
