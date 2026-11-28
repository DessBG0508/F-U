import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createOrder,
  findOrderByReference,
  findProductById,
  type RowOrder,
} from "@/lib/data";
import { resolveCatalogLine } from "@/lib/catalog";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, clientIp, clientUserAgent, rateLimitedResponse } from "@/lib/rate-limit";
import { botFieldsSchema, validateBody } from "@/lib/validation";
import { botGuard } from "@/lib/captcha";
import { audit, AUDIT_ACTIONS } from "@/lib/audit";
import { trackServerEvent } from "@/lib/analytics-server";
import { notifyPaymentInstructions, notifyOrderStatus } from "@/lib/mail-notify";
import { convertCartPing } from "@/lib/emails-store";
import {
  getPaymentProvider,
  isTransferMethodLabel,
  type TransferInstructions,
} from "@/lib/payments/provider";

export const dynamic = "force-dynamic";

/* POST /api/orders — registrar pedido por encargo (vincula sesión si existe).
   Flujo híbrido de pagos:
   · transferencia → orden pendiente_pago + payment FU-XXXXXX + email con
     instrucciones (banco, monto exacto, concepto, 72 h para comprobante)
   · resto de formas de pago → POR_ENCARGO (como siempre)
   Protegido: rate limit 10/min/IP + honeypot/Turnstile.

   AUDITORÍA H1/B20: el precio del carrito ya NO se confía al cliente —
   se recalcula SIEMPRE contra el catálogo (variante por sizeLabel). El
   esquema ni siquiera acepta price/total del body (zod los descarta). */

const orderSchema = z.object({
  customer: z.string().min(2, "Nombre demasiado corto").max(120),
  phone: z.string().min(8, "Teléfono inválido").max(30),
  email: z.string().email("Correo inválido").optional().or(z.literal("")),
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(64),
        sizeLabel: z.string().max(40),
        qty: z.number().int().min(1).max(9),
      })
    )
    .min(1, "El carrito está vacío")
    .max(20, "Demasiados artículos"),
  paymentMethod: z.string().min(2).max(60).optional(),
  paymentMethodId: z.string().max(60).optional(),
  ...botFieldsSchema,
});

/**
 * Recalcula la línea del pedido contra el catálogo vigente.
 * Primero el catálogo normalizado (ids de CatalogProduct/slug — fuente
 * del storefront actual); como red defensiva, el modelo legacy.
 * Devuelve null si el producto/variante no existe o está inactivo.
 */
async function resolveCatalogItem(
  productId: string,
  sizeLabel: string
): Promise<{ name: string; sizeLabel: string; price: number } | null> {
  const catalog = await resolveCatalogLine(productId, sizeLabel);
  if (catalog) return catalog;

  const product = await findProductById(productId);
  if (!product || !product.active) return null;

  const wanted = sizeLabel.trim().toLowerCase();
  if (product.sizes?.length) {
    const size =
      product.sizes.find((s) => (s.label ?? `${s.ml} ml`).toLowerCase() === wanted) ??
      product.sizes.find((s) => String(s.ml) === wanted.replace(/\s*ml$/i, ""));
    if (!size) return null;
    return {
      name: product.name,
      sizeLabel: size.label ?? `${size.ml} ml`,
      price: size.price,
    };
  }
  return { name: product.name, sizeLabel: sizeLabel || product.name, price: product.price };
}

export async function POST(req: NextRequest) {
  try {
    const rl = await rateLimit(`orders:${clientIp(req)}`, 10, 60_000);
    if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

    const parsed = await validateBody(req, orderSchema);
    if (!parsed.ok) return parsed.response;

    const bot = await botGuard(parsed.data, clientIp(req));
    if (!bot.ok) {
      return NextResponse.json({ error: bot.error }, { status: 400 });
    }

    const sessionUser = await getSessionUser();

    /* Referencia con aleatoriedad (L5): 6 dígitos random en lugar del
     * sufijo del epoch (predecible y colisionable bajo carga). */
    const reference = `FU-${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;

    /* Recálculo server-side contra el catálogo (H1): precio, nombre y
     * variante SIEMPRE de la DB. 400 si cualquier línea no cuadra. */
    const items: {
      productId: string;
      name: string;
      sizeLabel: string;
      price: number;
      qty: number;
    }[] = [];
    for (const line of parsed.data.items) {
      const resolved = await resolveCatalogItem(line.productId, line.sizeLabel);
      if (!resolved) {
        return NextResponse.json(
          { error: "Un artículo del carrito ya no está disponible" },
          { status: 400 }
        );
      }
      items.push({
        productId: line.productId,
        name: resolved.name,
        sizeLabel: resolved.sizeLabel,
        price: resolved.price,
        qty: line.qty,
      });
    }
    const total = items.reduce((acc, i) => acc + i.price * i.qty, 0);

    const isTransfer = isTransferMethodLabel(parsed.data.paymentMethod);

    const sessionIdHeader =
      req.headers.get("x-fu-anon-sid")?.slice(0, 64) || `ip-${clientIp(req)}`;

    /* Carrito abandonado: el carrito se convirtió → no enviar email.
     * El sid debe coincidir con el del ping: user:<uid> con sesión,
     * sessionId anónimo sin ella. */
    void convertCartPing(sessionUser ? `user:${sessionUser.id}` : sessionIdHeader).catch(() => {});

    const order: RowOrder = await createOrder({
      reference,
      customer: parsed.data.customer.trim(),
      phone: parsed.data.phone.trim(),
      email: parsed.data.email?.trim() || sessionUser?.email || null,
      items,
      total,
      status: isTransfer ? "pendiente_pago" : "POR_ENCARGO",
      paymentMethod: parsed.data.paymentMethod?.trim() || "POR_CONFIRMAR",
      userId: sessionUser?.id ?? null,
    });

    /* Pago por transferencia: instrucciones con referencia única FU-XXXXXX */
    let payment: {
      reference: string;
      amount: number;
      currency: string;
      expiresAt: string;
      instructions: TransferInstructions;
    } | null = null;

    /* Funnel analytics (server-side): checkout_complete — first-party en
     * analytics_events + reenvío a GA4/Mixpanel si hay credenciales.
     * sessionId: el cliente lo manda en el header x-fu-anon-sid (apiFetch);
     * fallback anónimo por IP (sin PII agregada). */
    void trackServerEvent({
      name: "checkout_complete",
      props: {
        order: order.reference,
        total,
        items: items.length,
        method: parsed.data.paymentMethod ?? "",
        /* Detalle para GA4 MP (purchase_server, Enhanced Ecommerce). */
        items_detail: items.map((i) => ({
          productId: i.productId,
          name: i.name,
          sizeLabel: i.sizeLabel,
          price: i.price,
          qty: i.qty,
        })),
      },
      sessionId: sessionIdHeader,
      userId: sessionUser?.id ?? null,
      path: "/checkout",
      userAgent: clientUserAgent(req),
    });

    if (isTransfer) {
      const provider = getPaymentProvider("transferencia");
      const result = await provider!.createPayment({
        order,
        methodId: parsed.data.paymentMethodId ?? null,
      });

      if (result.ok) {
        payment = {
          reference: result.payment.reference,
          amount: result.payment.amount,
          currency: result.payment.currency,
          expiresAt: result.payment.expiresAt,
          instructions: result.instructions!,
        };

        /* Email con instrucciones vía COLA (React Email + reintentos) y
         * confirmación de reserva recibida. Sin bloqueo si fallan. */
        notifyPaymentInstructions(
          { ...order, items: order.items, userId: order.userId },
          {
            reference: result.payment.reference,
            amount: result.payment.amount,
            bankName: result.instructions?.bankName,
            accountHolder: result.instructions?.accountHolder,
            accountNumber: result.instructions?.accountNumber,
            clabe: result.instructions?.clabe,
            swift: result.instructions?.swift,
            instructions: result.instructions?.instructions,
            expiresAt: new Date(result.payment.expiresAt).toLocaleString("es-MX", {
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            }),
          }
        );
        notifyOrderStatus(
          { ...order, items: order.items, userId: order.userId },
          "pendiente_pago"
        );

        await audit({
          action: AUDIT_ACTIONS.paymentInstructionsSent,
          userId: sessionUser?.id ?? null,
          userEmail: order.email ?? null,
          resource: payment.reference,
          req,
          details: {
            order: order.reference,
            amount: payment.amount,
            currency: payment.currency,
            expira: payment.expiresAt,
          },
        });
      } else {
        console.error("[orders] pago transferencia no creado:", result.error);
      }
    } else {
      /* Reserva sin transferencia: confirmación de encargo recibido. */
      notifyOrderStatus(
        { ...order, items: order.items, userId: order.userId },
        "POR_ENCARGO"
      );
    }

    return NextResponse.json({
      ok: true,
      reference,
      eta: "2 semanas",
      status: order.status,
      ...(payment ? { payment } : {}),
    });
  } catch (error) {
    console.error("POST /api/orders error:", error);
    return NextResponse.json(
      { error: "No se pudo registrar el pedido" },
      { status: 500 }
    );
  }
}

/* GET /api/orders?reference=FU-123456&phone=... — consulta pública de pedido.
 * AUDITORÍA H3: rate limit 10/min/IP — la referencia es adivinable en
 * teoría; el factor teléfono + límite de intentos la mantiene resistente. */

export async function GET(req: NextRequest) {
  try {
    const rl = await rateLimit(`orders-lookup:${clientIp(req)}`, 10, 60_000);
    if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

    const { searchParams } = new URL(req.url);
    const reference = searchParams.get("reference")?.trim().toUpperCase();
    const phone = searchParams.get("phone")?.trim();

    if (!reference || !phone) {
      return NextResponse.json(
        { error: "Escribe la referencia y el teléfono del pedido" },
        { status: 400 }
      );
    }

    const order = await findOrderByReference(reference);
    if (!order || order.phone.replace(/\s/g, "") !== phone.replace(/\s/g, "")) {
      return NextResponse.json(
        { error: "No encontramos un pedido con esos datos" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      order: {
        reference: order.reference,
        customer: order.customer,
        items: order.items,
        total: order.total,
        status: order.status,
        paymentMethod: order.paymentMethod,
        paymentConfirmed: order.paymentConfirmed,
        createdAt: order.createdAt,
      },
    });
  } catch (error) {
    console.error("GET /api/orders error:", error);
    return NextResponse.json(
      { error: "No se pudo consultar el pedido" },
      { status: 500 }
    );
  }
}
