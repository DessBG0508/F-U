/**
 * REGISTRO DE PLANTILLAS DE EMAIL — F&U Perfumes.
 *
 * renderEmail(id, vars, opts) es el ÚNICO punto de renderizado usado por
 * mail-queue.ts: devuelve subject + html + text y la categoría
 * (transaccional | marketing) que decide proveedor (Resend/Brevo),
 * tracking y el enlace de baja OBLIGATORIO (CAN-SPAM + GDPR).
 *
 * Cada plantilla vive en src/emails/templates/<id>.tsx y exporta
 * build(vars, base, unsub) → { subject, element }.
 */

import { render } from "@react-email/render";
import { createHmac } from "crypto";
import type { ReactElement } from "react";
import { signingSecret } from "@/lib/auth";

export type EmailTemplateId =
  | "welcome"
  | "order_received"
  | "payment_instructions"
  | "payment_confirmed"
  | "payment_rejected"
  | "order_in_production"
  | "order_ready"
  | "order_delivered"
  | "newsletter_welcome"
  | "newsletter_weekly"
  | "abandoned_cart"
  | "password_reset"
  | "arco_request"
  | "comprobante_received"
  | "account_cancelled";

export type EmailCategory = "transaccional" | "marketing";

export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
  category: EmailCategory;
};

export const EMAIL_CATEGORY: Record<EmailTemplateId, EmailCategory> = {
  welcome: "transaccional",
  order_received: "transaccional",
  payment_instructions: "transaccional",
  payment_confirmed: "transaccional",
  payment_rejected: "transaccional",
  order_in_production: "transaccional",
  order_ready: "transaccional",
  order_delivered: "transaccional",
  newsletter_welcome: "transaccional",
  newsletter_weekly: "marketing",
  abandoned_cart: "marketing",
  password_reset: "transaccional",
  arco_request: "transaccional",
  comprobante_received: "transaccional",
  account_cancelled: "transaccional",
};

/* ---------- Utilidades compartidas ---------- */

/** Base absoluta del sitio para los enlaces del email. */
export function siteBaseUrl(explicit?: string): string {
  return (
    explicit?.replace(/\/+$/, "") ||
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
    process.env.SITE_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000"
  );
}

/**
 * Enlace de baja firmado (HMAC) — no se puede forzar la baja de un
 * tercero editando el email en la URL. Ver /api/e/unsub.
 */
export function unsubscribeLink(email: string, base: string): string {
  const e = Buffer.from(email.toLowerCase()).toString("base64url");
  const sig = createHmac("sha256", signingSecret())
    .update(e)
    .digest("base64url");
  return `${base}/api/e/unsub?e=${e}&t=${sig}`;
}

/** Desuscripción en encabezados List-Unsubscribe (mejora deliverability). */
export function listUnsubscribeHeader(email: string, base: string): string {
  return `<${unsubscribeLink(email, base)}>`;
}

/* ---------- Contrato de cada builder ---------- */

export type TemplateBuild = { subject: string; element: ReactElement };

type Builder = (
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
) => TemplateBuild;

/* ---------- Builders (un archivo por plantilla) ---------- */

import { buildWelcome } from "./templates/welcome";
import { buildOrderReceived } from "./templates/order-received";
import { buildPaymentInstructions } from "./templates/payment-instructions";
import { buildPaymentConfirmed } from "./templates/payment-confirmed";
import { buildPaymentRejected } from "./templates/payment-rejected";
import { buildOrderInProduction } from "./templates/order-in-production";
import { buildOrderReady } from "./templates/order-ready";
import { buildOrderDelivered } from "./templates/order-delivered";
import { buildNewsletterWelcome } from "./templates/newsletter-welcome";
import { buildNewsletterWeekly } from "./templates/newsletter-weekly";
import { buildAbandonedCart } from "./templates/abandoned-cart";
import { buildPasswordReset } from "./templates/password-reset";
import { buildArcoRequest } from "./templates/arco-request";
import { buildComprobanteReceived } from "./templates/comprobante-received";
import { buildAccountCancelled } from "./templates/account-cancelled";

const BUILDERS: Record<EmailTemplateId, Builder> = {
  welcome: buildWelcome,
  order_received: buildOrderReceived,
  payment_instructions: buildPaymentInstructions,
  payment_confirmed: buildPaymentConfirmed,
  payment_rejected: buildPaymentRejected,
  order_in_production: buildOrderInProduction,
  order_ready: buildOrderReady,
  order_delivered: buildOrderDelivered,
  newsletter_welcome: buildNewsletterWelcome,
  newsletter_weekly: buildNewsletterWeekly,
  abandoned_cart: buildAbandonedCart,
  password_reset: buildPasswordReset,
  arco_request: buildArcoRequest,
  comprobante_received: buildComprobanteReceived,
  account_cancelled: buildAccountCancelled,
};

/** Texto plano de respaldo (clientes sin HTML). */
function toPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h1|h2|h3)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * renderEmail — punto único de render. Lanza si `vars` no trae los
 * campos requeridos de la plantilla (fallo explícito, nunca silencioso).
 */
export async function renderEmail(
  id: EmailTemplateId,
  vars: Record<string, unknown>,
  opts?: { to?: string; base?: string }
): Promise<RenderedEmail> {
  const builder = BUILDERS[id];
  if (!builder) throw new Error(`[emails] plantilla desconocida: ${id}`);
  const base = siteBaseUrl(opts?.base);
  const category = EMAIL_CATEGORY[id];
  const unsub =
    opts?.to && category === "marketing"
      ? unsubscribeLink(opts.to, base)
      : undefined;

  const { subject, element } = builder(vars, base, unsub);
  const html = await render(element);
  const text = await render(element, { plainText: true }).catch(() =>
    toPlainText(html)
  );
  return { subject, html, text, category };
}
