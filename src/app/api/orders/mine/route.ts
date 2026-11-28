import { NextResponse } from "next/server";
import { listOrdersByUser, listPaymentsByOrderIds } from "@/lib/data";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/* GET /api/orders/mine — pedidos del usuario con sesión activa.
   Incluye el pago por transferencia (sin el comprobante en claro:
   se sirve bajo demanda con GET /api/payments/file). */

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Sin sesión activa" }, { status: 401 });
    }

    const orders = await listOrdersByUser(user.id);
    const payments = await listPaymentsByOrderIds(orders.map((o) => o.id));
    const latestByOrder = new Map<string, (typeof payments)[number]>();
    for (const p of payments) {
      if (!latestByOrder.has(p.orderId)) latestByOrder.set(p.orderId, p);
    }

    return NextResponse.json({
      ok: true,
      orders: orders.map((o) => {
        const p = latestByOrder.get(o.id);
        return {
          reference: o.reference,
          customer: o.customer,
          phone: o.phone,
          items: o.items,
          total: o.total,
          status: o.status,
          paymentMethod: o.paymentMethod,
          createdAt: o.createdAt,
          ...(p
            ? {
                payment: {
                  reference: p.reference,
                  amount: p.amount,
                  currency: p.currency,
                  attempt: p.attempt,
                  status: p.status,
                  hasComprobante: p.hasComprobante,
                  comprobanteName: p.comprobanteName,
                  comprobanteType: p.comprobanteType,
                  expiresAt: p.expiresAt,
                  rejectionReason: p.rejectionReason,
                  validatedAt: p.validatedAt,
                },
              }
            : {}),
        };
      }),
    });
  } catch (error) {
    console.error("GET /api/orders/mine error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar tu historial" },
      { status: 500 }
    );
  }
}
