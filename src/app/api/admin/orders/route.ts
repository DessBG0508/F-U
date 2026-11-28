import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  clampListLimit,
  listAllOrders,
  updateOrder,
} from "@/lib/data";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";
import { notifyOrderStatus } from "@/lib/mail-notify";
import { STATUS_LABEL } from "@/lib/order-status";

export const dynamic = "force-dynamic";

/**
 * /api/admin/orders con RBAC granular:
 *   GET   → orders:read    (admin, finance, support, superadmin)
 *   PATCH → orders:update  (admin, finance, superadmin) — support SOLO lectura.
 * Rate limit 60/min · body con zod · acción registrada en audit_logs ·
 * email automático al cliente en cada cambio de estado.
 *
 * Ciclo de vida (pagos por transferencia):
 *   pendiente_pago → comprobante_subido → pago_confirmado → en_produccion
 *   → en_taller → listo → entregado   (+ pago_rechazado)
 * Ciclo clásico (efectivo en punto de entrega): POR_ENCARGO → EN_TALLER → …
 */

const ORDER_STATUSES = [
  "POR_ENCARGO",
  "pendiente_pago",
  "comprobante_subido",
  "pago_rechazado",
  "pago_confirmado",
  "en_produccion",
  "EN_TALLER",
  "LISTO",
  "ENTREGADO",
] as const;

const patchSchema = z
  .object({
    reference: z.string().min(3).max(40),
    status: z.enum(ORDER_STATUSES).optional(),
    paymentConfirmed: z.boolean().optional(),
  })
  .refine(
    (d) => d.status !== undefined || d.paymentConfirmed !== undefined,
    { message: "Nada que actualizar" }
  );

/* GET /api/admin/orders — lista completa de encargos */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("orders", "read")(req);
  if (guard.response) return guard.response;
  try {
    /* AUDITORÍA B16 — paginación: ?limit (default 200, máx 500). */
    const { searchParams } = new URL(req.url);
    const rawLimit = searchParams.get("limit");
    const limit = rawLimit !== null ? clampListLimit(rawLimit) : 200;
    const orders = await listAllOrders(limit);
    return NextResponse.json({ ok: true, orders, limit });
  } catch (error) {
    console.error("GET /api/admin/orders error:", error);
    return NextResponse.json(
      { error: "No se pudieron cargar los pedidos" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requirePermission("orders", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, patchSchema);
    if (!parsed.ok) return parsed.response;

    const before = (await listAllOrders()).find(
      (o) => o.reference === parsed.data.reference
    );

    const order = await updateOrder(parsed.data.reference, {
      status: parsed.data.status,
      paymentConfirmed: parsed.data.paymentConfirmed,
    });
    if (!order) {
      return NextResponse.json(
        { error: "No encontramos ese pedido" },
        { status: 404 }
      );
    }

    await audit({
      action: AUDIT_ACTIONS.adminOrderUpdated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: order.reference,
      req,
      details: {
        status: parsed.data.status ?? order.status,
        paymentConfirmed:
          parsed.data.paymentConfirmed ?? order.paymentConfirmed,
      },
    });

    /* Email automático al cliente en cada cambio de estado — la plantilla
     * específica la elige notifyOrderStatus (order_received, payment_*,
     * order_in_production, order_ready, order_delivered). */
    const statusChanged =
      parsed.data.status !== undefined && before?.status !== order.status;
    if (statusChanged && order.email) {
      notifyOrderStatus(
        {
          reference: order.reference,
          customer: order.customer,
          email: order.email,
          userId: order.userId,
          total: order.total,
          items: order.items,
          status: order.status,
        },
        order.status
      );
    }

    return NextResponse.json({
      ok: true,
      order: {
        reference: order.reference,
        status: order.status,
        paymentConfirmed: order.paymentConfirmed,
      },
    });
  } catch (error) {
    console.error("PATCH /api/admin/orders error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar el pedido" },
      { status: 500 }
    );
  }
}
