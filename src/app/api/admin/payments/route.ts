import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getPaymentComprobante,
  listPayments,
  updateOrder,
  updatePayment,
  type RowOrder,
} from "@/lib/data";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit, AUDIT_ACTIONS } from "@/lib/audit";
import { notifyOrderStatus } from "@/lib/mail-notify";

export const dynamic = "force-dynamic";

/**
 * /api/admin/payments — validación manual de transferencias (RBAC granular):
 *   GET            → orders:read   (admin, finance, support, superadmin)
 *   GET ?file=id   → orders:read   — data URL del comprobante bajo demanda
 *   POST           → orders:update (admin, finance, superadmin)
 *                     · action "validate" → pago validado, orden
 *                       pago_confirmado + email al cliente
 *                     · action "reject" (motivo obligatorio) → pago
 *                       rechazado, orden pago_rechazado + email al cliente
 * Cada decisión queda en audit_logs con el email del admin que la tomó
 * (criterio de aceptación: histórico completo de validaciones por admin).
 */

const actionSchema = z
  .object({
    paymentId: z.string().min(6).max(64),
    action: z.enum(["validate", "reject"]),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.action !== "reject" || (d.reason?.length ?? 0) >= 5, {
    message: "El motivo del rechazo es obligatorio (mínimo 5 caracteres)",
    path: ["reason"],
  });

/* GET /api/admin/payments[?status=pendiente|validado|rechazado|all][&file=paymentId] */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("orders", "read")(req);
  if (guard.response) return guard.response;

  try {
    const { searchParams } = new URL(req.url);

    /* Comprobante bajo demanda (data URL pesada fuera de las listas).
     * AUDITORÍA B20/L4: id validado con zod (antes string crudo). */
    const fileSchema = z.string().min(4).max(64);
    const fileIdRaw = searchParams.get("file");
    const fileId = fileIdRaw ? fileSchema.safeParse(fileIdRaw).data : undefined;
    if (fileIdRaw && !fileId) {
      return NextResponse.json({ error: "Id de pago inválido" }, { status: 400 });
    }
    if (fileId) {
      const file = await getPaymentComprobante(fileId);
      if (!file) {
        return NextResponse.json(
          { error: "No encontramos ese pago" },
          { status: 404 }
        );
      }
      return NextResponse.json({ ok: true, ...file });
    }

    const statusParam = searchParams.get("status");
    /* AUDITORÍA B16 — paginación ?limit (default 200, máx 500). */
    const limitSchema = z.coerce.number().int().min(1).max(500).catch(200);
    const limit = limitSchema.parse(searchParams.get("limit") ?? 200);
    const payments = await listPayments(
      statusParam && statusParam !== "all"
        ? {
            status: statusParam as "pendiente" | "validado" | "rechazado",
          }
        : undefined,
      limit
    );

    return NextResponse.json({ ok: true, payments, limit });
  } catch (error) {
    console.error("GET /api/admin/payments error:", error);
    return NextResponse.json(
      { error: "No se pudieron cargar los pagos" },
      { status: 500 }
    );
  }
}

/* POST /api/admin/payments — validar o rechazar un pago */
export async function POST(req: NextRequest) {
  const guard = await requirePermission("orders", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, actionSchema);
    if (!parsed.ok) return parsed.response;

    const { paymentId, action, reason } = parsed.data;

    /* El pago + su pedido (para monto, cliente y estado) — B16: margen alto */
    const payments = await listPayments(undefined, 500);
    const payment = payments.find((p) => p.id === paymentId);
    if (!payment) {
      return NextResponse.json(
        { error: "No encontramos ese pago" },
        { status: 404 }
      );
    }
    if (payment.status !== "pendiente") {
      return NextResponse.json(
        { error: `Este pago ya está ${payment.status}` },
        { status: 400 }
      );
    }

    const validatedAt = new Date().toISOString();
    const validatedBy = guard.user.email;

    if (action === "validate") {
      await updatePayment(paymentId, {
        status: "validado",
        validatedBy,
        validatedAt,
        rejectionReason: null,
      });
      const order: RowOrder | null = await updateOrder(payment.orderReference!, {
        paymentConfirmed: true,
        status: "pago_confirmado",
      });

      await audit({
        action: AUDIT_ACTIONS.paymentValidated,
        userId: guard.user.id,
        userEmail: guard.user.email,
        role: guard.roles[0] ?? null,
        resource: payment.reference,
        req,
        details: {
          order: payment.orderReference,
          amount: payment.amount,
          currency: payment.currency,
          cliente: payment.customer,
        },
      });

      if (order?.email) {
        /* Pago validado → payment_confirmed vía cola (React Email). */
        notifyOrderStatus(
          {
            reference: order.reference,
            customer: order.customer,
            email: order.email,
            userId: order.userId,
            total: order.total,
            items: order.items,
            status: "pago_confirmado",
          },
          "pago_confirmado"
        );
      }

      return NextResponse.json({
        ok: true,
        action: "validate",
        payment: { id: paymentId, status: "validado", validatedBy, validatedAt },
        orderStatus: order?.status ?? "pago_confirmado",
      });
    }

    /* action === "reject" */
    await updatePayment(paymentId, {
      status: "rechazado",
      validatedBy,
      validatedAt,
      rejectionReason: reason!.slice(0, 500),
    });
    const payableStates = ["pendiente_pago", "comprobante_subido", "pago_rechazado"];
    if (payableStates.includes(payment.orderStatus ?? "")) {
      await updateOrder(payment.orderReference!, { status: "pago_rechazado" });
    }

    await audit({
      action: AUDIT_ACTIONS.paymentRejected,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: payment.reference,
      req,
      details: {
        order: payment.orderReference,
        amount: payment.amount,
        motivo: reason,
        cliente: payment.customer,
      },
    });

    if (payment.email) {
      /* Pago rechazado → payment_rejected con motivo + reintento. */
      notifyOrderStatus(
        {
          reference: payment.orderReference ?? payment.reference,
          customer: payment.customer ?? "cliente",
          email: payment.email,
          status: "pago_rechazado",
        },
        "pago_rechazado",
        { reason: reason!.slice(0, 500) }
      );
    }

    return NextResponse.json({
      ok: true,
      action: "reject",
      payment: {
        id: paymentId,
        status: "rechazado",
        validatedBy,
        validatedAt,
        rejectionReason: reason,
      },
      orderStatus: "pago_rechazado",
    });
  } catch (error) {
    console.error("POST /api/admin/payments error:", error);
    return NextResponse.json(
      { error: "No se pudo procesar el pago" },
      { status: 500 }
    );
  }
}
