/**
 * PUENTE DE NOTIFICACIONES — F&U Perfumes.
 *
 * Funciones de alto nivel que llaman las rutas de la app. Cada una
 * ENCOLA (enqueueEmail) — el worker hace el envío con reintentos y
 * rate limit. Nunca lanza: un email no puede romper el flujo principal.
 *
 * Mapa de estados de pedido → plantilla:
 *   POR_ENCARGO / pendiente_pago → order_received
 *   comprobante_subido           → comprobante_received
 *   pago_confirmado              → payment_confirmed
 *   pago_rechazado               → payment_rejected (+ motivo)
 *   en_produccion / EN_TALLER    → order_in_production
 *   LISTO                        → order_ready (recoger en tienda)
 *   ENTREGADO                    → order_delivered (+ pedido de reseña)
 */

import { enqueueEmail } from "@/lib/mail-queue";
import { siteBaseUrl } from "@/emails";
import type { OrderItem } from "@/emails/props";
import { cacheDel, cacheGet, cacheSet } from "@/lib/cache";
import { randomBytes } from "crypto";
import { getCatalogProducts } from "@/lib/catalog";
import { canReceiveMarketing } from "@/lib/data";
import { incrCounter } from "@/lib/monitoring";

export type NotifyOrder = {
  reference: string;
  customer: string;
  email?: string | null;
  userId?: string | null;
  total?: number;
  /** JSON del pedido o items ya parseados (RowOrderItem[]) */
  items?: string | { name?: unknown; sizeLabel?: unknown; sizeMl?: unknown; qty?: unknown; price?: unknown }[];
  status: string;
};

/** Parseo defensivo del JSON de items del pedido. */
function orderItems(itemsJson?: NotifyOrder["items"]): OrderItem[] {
  let raw: Record<string, unknown>[] = [];
  if (!itemsJson) return [];
  try {
    raw = (typeof itemsJson === "string" ? JSON.parse(itemsJson) : itemsJson) as Record<string, unknown>[];
  } catch {
    return [];
  }
  return raw
    .filter((i) => i && typeof i === "object")
    .map((i) => ({
      name: String(i.name ?? ""),
      sizeLabel: String(i.sizeLabel ?? `${i.sizeMl ?? ""} ml`),
      qty: Number(i.qty ?? 1),
      price: Number(i.price ?? 0),
    }))
    .slice(0, 8);
}

function catchVoid(promise: Promise<unknown>, label: string): void {
  void promise.catch((error) =>
    console.error(`[mail-notify] ${label}:`, error)
  );
}

/* ---------- Bienvenida + verificación de email ---------- */

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 h

/**
 * notifyWelcome — tras el registro: email de bienvenida con enlace de
 * verificación (token opaco en caché, 24 h, un solo uso).
 */
export async function notifyWelcome(
  userId: string,
  email: string,
  name: string
): Promise<void> {
  try {
    const base = siteBaseUrl();
    const token = randomBytes(24).toString("base64url");
    await cacheSet("misc", `verify-email:${token}`, userId, VERIFY_TTL_MS);
    catchVoid(
      enqueueEmail(
        "welcome",
        email,
        { name, verifyUrl: `${base}/api/auth/verify-email?token=${token}` },
        { userId }
      ),
      "welcome"
    );
    incrCounter("mail.welcome");
  } catch (error) {
    console.error("[mail-notify] welcome:", error);
  }
}

/* ---------- Estados de pedido ---------- */

export const ORDER_STATUS_LABEL: Record<string, string> = {
  POR_ENCARGO: "Reserva por encargo",
  pendiente_pago: "Pendiente de pago",
  comprobante_subido: "Comprobante recibido",
  pago_rechazado: "Pago rechazado",
  pago_confirmado: "Pago confirmado",
  en_produccion: "En preparación",
  EN_TALLER: "En punto de entrega",
  LISTO: "Listo para recoger",
  ENTREGADO: "Entregado",
};

/** URL absoluta del pedido (cuenta o consulta pública por referencia). */
function orderUrl(reference: string, base: string): string {
  return `${base}/pedidos?ref=${reference}`;
}

/**
 * notifyOrderStatus — email al cliente en cada cambio de estado
 * (criterio: < 60 s). Elegirá la plantilla específica del estado;
 * estados sin plantilla propia no envían (evita spam interno).
 */
export function notifyOrderStatus(
  order: NotifyOrder,
  newStatus: string,
  extra?: { reason?: string; reviewSlug?: string }
): void {
  if (!order.email) return;
  const base = siteBaseUrl();
  const vars = {
    name: order.customer,
    reference: order.reference,
    total: order.total,
    items: orderItems(order.items),
    eta: "~2 semanas",
    orderUrl: orderUrl(order.reference, base),
    ...(extra?.reason ? { reason: extra.reason } : {}),
    ...(extra?.reviewSlug
      ? { reviewUrl: `${base}/producto/${extra.reviewSlug}` }
      : {}),
  };

  const templateByStatus: Record<string, Parameters<typeof enqueueEmail>[0]> = {
    POR_ENCARGO: "order_received",
    pendiente_pago: "order_received",
    comprobante_subido: "comprobante_received",
    pago_confirmado: "payment_confirmed",
    pago_rechazado: "payment_rejected",
    en_produccion: "order_in_production",
    EN_TALLER: "order_in_production",
    LISTO: "order_ready",
    ENTREGADO: "order_delivered",
  };

  const template = templateByStatus[newStatus];
  if (!template) return; // estados administrativos sin email propio

  catchVoid(
    enqueueEmail(
      template,
      order.email,
      vars,
      { userId: order.userId ?? null, orderId: order.reference }
    ),
    `order:${template}`
  );
  incrCounter(`mail.${template}`);
}

/* ---------- Instrucciones de transferencia ---------- */

export type NotifyInstructions = {
  reference: string;
  amount: number;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  clabe?: string;
  swift?: string;
  instructions?: string;
  expiresAt?: string;
};

export function notifyPaymentInstructions(
  order: NotifyOrder,
  i: NotifyInstructions
): void {
  if (!order.email) return;
  const base = siteBaseUrl();
  catchVoid(
    enqueueEmail(
      "payment_instructions",
      order.email,
      {
        name: order.customer,
        reference: i.reference,
        total: order.total,
        items: orderItems(order.items),
        amount: i.amount,
        bankName: i.bankName,
        accountHolder: i.accountHolder,
        accountNumber: i.accountNumber,
        clabe: i.clabe,
        swift: i.swift,
        instructions: i.instructions,
        expiresAt: i.expiresAt,
        orderUrl: orderUrl(order.reference, base),
      },
      { userId: order.userId ?? null, orderId: order.reference }
    ),
    "payment_instructions"
  );
  incrCounter("mail.payment_instructions");
}

/* ---------- ARCO (derechos LFPDPPP) ---------- */

export function notifyArcoRequest(
  email: string,
  name: string,
  type: "ACCESS" | "RECTIFY" | "CANCEL" | "OPPOSE"
): void {
  catchVoid(
    enqueueEmail("arco_request", email, {
      name,
      type,
      receivedAt: new Date().toLocaleDateString("es-MX", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
      slaDays: 3,
    }),
    "arco_request"
  );
  incrCounter("mail.arco_request");
}

/* ---------- Restablecer contraseña ---------- */

export function notifyPasswordReset(
  email: string,
  name: string,
  token: string
): void {
  const base = siteBaseUrl();
  catchVoid(
    enqueueEmail("password_reset", email, {
      name,
      resetUrl: `${base}/restablecer?token=${token}`,
      expiresInMin: 30,
    }),
    "password_reset"
  );
  incrCounter("mail.password_reset");
}

/* ---------- Digest semanal (marketing, opt-in + baja obligatoria) ---------- */

/**
 * sendWeeklyDigest — "top novedades + promo" a TODOS los suscriptores
 * CONFIRMED cuyo consentimiento sigue vigente (canReceiveMarketing).
 * Devuelve el número de emails encolados. Brevo difiere si supera
 * el límite diario del plan free (la cola reintentará).
 */
export async function sendWeeklyDigest(): Promise<number> {
  const { listSubscribers } = await import("@/lib/data");
  const base = siteBaseUrl();
  const products = await getCatalogProducts();
  const top = [...products]
    .sort((a, b) => Number(b.isNew) - Number(a.isNew) || Number(b.featured) - Number(a.featured))
    .slice(0, 4)
    .map((p) => ({
      name: p.name,
      subtitle: p.subtitle,
      image: p.image.startsWith("http") ? p.image : `${base}${p.image}`,
      price: p.price,
      url: `${base}/producto/${p.slug}`,
    }));

  const subscribers = await listSubscribers();
  let queued = 0;
  for (const s of subscribers) {
    if (s.status !== "CONFIRMED") continue;
    if (!(await canReceiveMarketing(s.email))) continue;
    catchVoid(
      enqueueEmail(
        "newsletter_weekly",
        s.email,
        { name: s.name, products: top, unsubscribeUrl: "" },
        { userId: null }
      ),
      "newsletter_weekly"
    );
    queued += 1;
  }
  incrCounter("mail.newsletter_weekly", queued);
  return queued;
}

/* ---------- Utilidad: revocar token de verificación tras uso ---------- */

export async function consumeEmailVerification(token: string): Promise<string | null> {
  const key = `verify-email:${token}`;
  const uid = await cacheGet<string>("misc", key);
  if (!uid) return null;
  await cacheDel("misc", key); // un solo uso
  return uid;
}
