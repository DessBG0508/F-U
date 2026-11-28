import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  findLatestPaymentByOrderId,
  findOrderByReference,
  findOrderByPaymentReference,
  generatePaymentReference,
  updatePayment,
  createPayment,
  updateOrder,
  type RowOrder,
  type RowPayment,
} from "@/lib/data";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { validateBody } from "@/lib/validation";
import { audit, AUDIT_ACTIONS } from "@/lib/audit";
import { notifyOrderStatus } from "@/lib/mail-notify";
import {
  COMPROBANTE_DEADLINE_HOURS,
  COMPROBANTE_MIME_TYPES,
  MAX_COMPROBANTE_BYTES,
} from "@/lib/payments/provider";

export const dynamic = "force-dynamic";

/**
 * POST /api/payments/upload — el cliente sube su comprobante de transferencia.
 *
 * · Autenticación flexible: con sesión (dueño del pedido) o con
 *   referencia + teléfono (compradores sin cuenta, mismo criterio que
 *   la consulta pública de pedidos).
 * · Imagen o PDF ≤ 5 MB (data URL comprimida en el cliente).
 * · Pago pendiente      → adjunta/reemplaza el comprobante.
 * · Pago rechazado      → nuevo intento: referencia nueva + 72 h nuevas.
 * · Pago validado       → rechazado (no hay nada que hacer).
 * · Plazo de 72 h vencido → rechazado con mensaje claro.
 */

const mimeRegex = new RegExp(
  `^data:(${COMPROBANTE_MIME_TYPES.join("|")});base64,[A-Za-z0-9+/=]+$`
);

/* AUDITORÍA B15 — verificación de MAGIC BYTES del contenido real (no del
 * prefijo declarado por el cliente): PNG, JPEG, WebP y PDF. */
const COMPROBANTE_MAGIC: { mime: string; test: (b: Buffer) => boolean }[] = [
  { mime: "image/png", test: (b) => b.length > 8 && b[0] === 0x89 && b.toString("hex", 1, 4) === "504e47" },
  { mime: "image/jpeg", test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/webp", test: (b) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" },
  { mime: "application/pdf", test: (b) => b.length > 5 && b.toString("ascii", 0, 5) === "%PDF-" },
];

function comprobanteMagicMime(dataUrl: string): string | null {
  const idx = dataUrl.indexOf(";base64,");
  if (idx < 0) return null;
  let buf: Buffer;
  try {
    buf = Buffer.from(dataUrl.slice(idx + 8), "base64");
  } catch {
    return null;
  }
  return COMPROBANTE_MAGIC.find((m) => m.test(buf))?.mime ?? null;
}

const DECLARED_TYPE_ALLOWED: Set<string> = new Set(COMPROBANTE_MIME_TYPES);

const uploadSchema = z.object({
  reference: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^FU-[A-Z0-9-]{3,12}$/, "Referencia inválida"),
  phone: z.string().trim().max(30).optional(),
  comprobante: z
    .string()
    .regex(mimeRegex, "Formato no permitido: usa imagen o PDF")
    .refine((v) => v.length <= Math.ceil(MAX_COMPROBANTE_BYTES * 1.4) + 256, {
      message: `El archivo supera ${MAX_COMPROBANTE_BYTES / (1024 * 1024)} MB`,
    }),
  comprobanteName: z.string().trim().max(180).optional(),
  comprobanteType: z
    .string()
    .trim()
    .max(80)
    .refine((v) => DECLARED_TYPE_ALLOWED.has(v), "Tipo de archivo no permitido")
    .optional(),
});

const normPhone = (p: string) => p.replace(/\s|-|\(|\)/g, "").toLowerCase();

export async function POST(req: NextRequest) {
  try {
    const rl = await rateLimit(`payments-upload:${clientIp(req)}`, 10, 60_000);
    if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

    const parsed = await validateBody(req, uploadSchema);
    if (!parsed.ok) return parsed.response;

    /* AUDITORÍA B15: el contenido debe coincidir con su MIME declarado —
     * se comparan los magic bytes reales contra el prefijo del data URL. */
    const declaredMime = parsed.data.comprobante.slice(
      5,
      parsed.data.comprobante.indexOf(";base64,")
    );
    if (comprobanteMagicMime(parsed.data.comprobante) !== declaredMime) {
      return NextResponse.json(
        { error: "El archivo no es una imagen o PDF válido" },
        { status: 400 }
      );
    }

    const sessionUser = await getSessionUser();

    /* La referencia puede ser del PEDIDO (FU-… del checkout) o del PAGO
       (intentos posteriores a un rechazo): buscamos en ambos. */
    let order: RowOrder | null = await findOrderByReference(parsed.data.reference);
    if (!order) {
      order = await findOrderByPaymentReference(parsed.data.reference);
    }
    if (!order) {
      return NextResponse.json(
        { error: "No encontramos un pedido con esa referencia" },
        { status: 404 }
      );
    }

    /* Propiedad del pedido: sesión válida o teléfono que coincide */
    const isOwner =
      (sessionUser && order.userId && order.userId === sessionUser.id) ||
      Boolean(
        parsed.data.phone &&
          normPhone(parsed.data.phone) === normPhone(order.phone)
      );

    if (!isOwner) {
      await audit({
        action: "payment.upload_denied",
        userId: sessionUser?.id ?? null,
        userEmail: sessionUser?.email ?? null,
        resource: parsed.data.reference,
        req,
        details: { motivo: "sin sesión dueña ni teléfono coincidente" },
      });
      return NextResponse.json(
        {
          error:
            "No puedes modificar este pedido: inicia sesión o indica el teléfono del pedido",
        },
        { status: 403 }
      );
    }

    const latest = await findLatestPaymentByOrderId(order.id);

    if (!latest) {
      return NextResponse.json(
        {
          error:
            "Este pedido no tiene un pago por transferencia asociado. Contacta a atención al cliente: atencion@fuperfumes.com.",
        },
        { status: 400 }
      );
    }

    if (latest.status === "validado") {
      return NextResponse.json(
        { error: "El pago de este pedido ya está validado" },
        { status: 400 }
      );
    }

    if (latest.status === "pendiente" && new Date(latest.expiresAt) < new Date()) {
      return NextResponse.json(
        {
          error:
            "El plazo de 72 h para subir el comprobante venció. Escribe a atencion@fuperfumes.com para reactivar tu pedido.",
        },
        { status: 400 }
      );
    }

    /* ¿Nuevo intento (tras rechazo) o reemplazo del pendiente? */
    let payment: RowPayment | null = latest;
    const newAttempt = latest.status === "rechazado";

    if (newAttempt) {
      const newRef = await generatePaymentReference();
      const expiresAt = new Date(
        Date.now() + COMPROBANTE_DEADLINE_HOURS * 60 * 60 * 1000
      ).toISOString();
      const created = await createPayment({
        orderId: order.id,
        methodId: latest.methodId,
        amount: order.total,
        currency: latest.currency,
        reference: newRef,
        attempt: latest.attempt + 1,
        expiresAt,
      });
      payment = await updatePayment(created.id, {
        comprobanteUrl: parsed.data.comprobante,
        comprobanteName: parsed.data.comprobanteName?.slice(0, 180) ?? null,
        comprobanteType: parsed.data.comprobanteType?.slice(0, 80) ?? null,
      });
    } else {
      payment = await updatePayment(latest.id, {
        comprobanteUrl: parsed.data.comprobante,
        comprobanteName: parsed.data.comprobanteName?.slice(0, 180) ?? null,
        comprobanteType: parsed.data.comprobanteType?.slice(0, 80) ?? null,
      });
    }

    if (!payment) {
      return NextResponse.json(
        { error: "No se pudo registrar el comprobante" },
        { status: 500 }
      );
    }

    /* Estado de la orden → comprobante_subido (si sigue en fase de pago) */
    const payableStates = ["pendiente_pago", "pago_rechazado", "comprobante_subido"];
    if (payableStates.includes(order.status)) {
      await updateOrder(order.reference, { status: "comprobante_subido" });
    }

    /* Auditoría: quién subió el comprobante */
    await audit({
      action: AUDIT_ACTIONS.paymentComprobanteUploaded,
      userId: sessionUser?.id ?? null,
      userEmail: order.email ?? sessionUser?.email ?? null,
      resource: payment.reference,
      req,
      details: {
        order: order.reference,
        intento: payment.attempt,
        nuevoIntento: newAttempt,
        archivo: payment.comprobanteName,
        tipo: payment.comprobanteType,
      },
    });

    /* Email de confirmación al cliente vía cola (comprobante_received) */
    if (order.email) {
      notifyOrderStatus(
        {
          reference: order.reference,
          customer: order.customer,
          email: order.email,
          userId: order.userId,
          total: order.total,
          items: order.items,
          status: "comprobante_subido",
        },
        "comprobante_subido"
      );
    }

    return NextResponse.json({
      ok: true,
      payment: {
        reference: payment.reference,
        attempt: payment.attempt,
        status: payment.status,
        expiresAt: payment.expiresAt,
      },
      orderStatus: "comprobante_subido",
    });
  } catch (error) {
    console.error("POST /api/payments/upload error:", error);
    return NextResponse.json(
      { error: "No se pudo subir el comprobante" },
      { status: 500 }
    );
  }
}
