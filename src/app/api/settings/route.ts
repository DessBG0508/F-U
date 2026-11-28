import { NextResponse } from "next/server";
import { getSettings, listActiveBanners, listActivePaymentAccounts } from "@/lib/data";

export const dynamic = "force-dynamic";

/* GET /api/settings — configuración pública del sitio
   (redes, contacto, formas de pago, inicio, SEO…) + cuentas bancarias
   activas de la tabla payment_methods + banners activos por ventana de
   fechas (editable desde /admin/banners). El cliente sondea cada 30 s,
   por lo que los cambios del panel se ven en vivo sin redeploy. */

export async function GET() {
  try {
    const [settings, accounts, banners] = await Promise.all([
      getSettings(),
      listActivePaymentAccounts().catch(() => []),
      listActiveBanners().catch(() => []),
    ]);
    return NextResponse.json({
      ok: true,
      settings,
      paymentAccounts: accounts,
      banners: banners.map((b) => ({
        id: b.id,
        position: b.position,
        imageUrl: b.imageUrl,
        linkUrl: b.linkUrl,
        alt: b.alt,
        startDate: b.startDate,
        endDate: b.endDate,
        sortOrder: b.sortOrder,
      })),
    });
  } catch (error) {
    console.error("GET /api/settings error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar la configuración" },
      { status: 500 }
    );
  }
}
