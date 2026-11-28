import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  findPaymentByReference,
  findOrderById,
  getPaymentComprobante,
  type RowOrder,
} from "@/lib/data";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * GET /api/payments/file?reference=FU-XXXXXX — comprobante bajo demanda.
 * Solo el dueño del pedido (sesión o teléfono del pedido). El data URL
 * del comprobante (≤5MB) NUNCA viaja en las listas; se pide aquí.
 */

const querySchema = z.object({
  reference: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^FU-[A-Z0-9-]{3,12}$/, "Referencia inválida"),
  phone: z.string().trim().max(30).optional(),
});

const normPhone = (p: string) => p.replace(/\s|-|\(|\)/g, "").toLowerCase();

export async function GET(req: NextRequest) {
  try {
    const rl = await rateLimit(`payments-file:${clientIp(req)}`, 30, 60_000);
    if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

    const params = Object.fromEntries(new URL(req.url).searchParams);
    const parsed = querySchema.safeParse(params);
    if (!parsed.success) {
      return NextResponse.json({ error: "Referencia inválida" }, { status: 400 });
    }

    const payment = await findPaymentByReference(parsed.data.reference);
    if (!payment) {
      return NextResponse.json(
        { error: "No encontramos ese pago" },
        { status: 404 }
      );
    }

    const order: RowOrder | null = await findOrderById(payment.orderId);
    if (!order) {
      return NextResponse.json(
        { error: "No encontramos el pedido del pago" },
        { status: 404 }
      );
    }

    const sessionUser = await getSessionUser();
    const isOwner =
      (sessionUser && order.userId && order.userId === sessionUser.id) ||
      Boolean(
        parsed.data.phone &&
          normPhone(parsed.data.phone) === normPhone(order.phone)
      );

    if (!isOwner) {
      await audit({
        action: "payment.file_denied",
        userId: sessionUser?.id ?? null,
        userEmail: sessionUser?.email ?? null,
        resource: payment.reference,
        req,
        details: { motivo: "comprobante ajeno" },
      });
      return NextResponse.json(
        { error: "No puedes ver este comprobante" },
        { status: 403 }
      );
    }

    const file = await getPaymentComprobante(payment.id);
    if (!file?.dataUrl) {
      return NextResponse.json(
        { error: "Este pago todavía no tiene comprobante" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      dataUrl: file.dataUrl,
      name: file.name,
      type: file.type,
    });
  } catch (error) {
    console.error("GET /api/payments/file error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el comprobante" },
      { status: 500 }
    );
  }
}
