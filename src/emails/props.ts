/**
 * PROPIEDADES DE LAS PLANTILLAS DE EMAIL — F&U Perfumes.
 *
 * Cada plantilla define el tipo de sus variables. Las variables viajan
 * como JSON en email_messages.payload y se validan al renderizar.
 * Las URLs siempre absolutas: el BASE_URL lo inyecta mail-queue.ts
 * (NEXT_PUBLIC_SITE_URL) — en los emails nunca hay enlaces relativos.
 */

export type OrderItem = {
  name: string;
  sizeLabel: string;
  qty: number;
  price: number;
};

/* ---------- Transaccionales ---------- */

export type WelcomeVars = {
  name: string;
  verifyUrl?: string; // si falta: se omite el botón (cuenta ya verificada)
};

export type OrderVars = {
  name: string;
  reference: string;
  total?: number;
  items?: OrderItem[];
  eta?: string; // p. ej. "~2 semanas"
  /** URL absoluta para ver el pedido (cuenta/pedidos) */
  orderUrl?: string;
};

export type PaymentInstructionsVars = OrderVars & {
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  clabe?: string;
  swift?: string;
  amount: number;
  expiresAt?: string; // fecha límite ya formateada
  instructions?: string;
};

export type PaymentRejectedVars = OrderVars & {
  reason: string;
  retryUrl?: string;
};

export type OrderDeliveredVars = OrderVars & {
  reviewUrl?: string; // ficha del producto para dejar reseña
};

export type NewsletterWelcomeVars = {
  name?: string;
  confirmUrl: string;
};

export type AbandonedCartVars = {
  name?: string;
  items: OrderItem[];
  total: number;
  cartUrl: string;
};

export type PasswordResetVars = {
  name: string;
  resetUrl: string;
  expiresInMin: number; // 30
};

export type ArcoRequestVars = {
  name: string;
  type: "ACCESS" | "RECTIFY" | "CANCEL" | "OPPOSE"; // tipo de derecho
  receivedAt: string; // fecha formateada
  slaDays: number; // 3 (72 h)
};

export type ComprobanteVars = {
  name: string;
  reference: string;
  orderUrl?: string;
};

export type AccountCancelledVars = {
  name: string;
  deadline: string; // fecha de anonimización ya formateada
};

/* ---------- Marketing ---------- */

export type NewsletterWeeklyVars = {
  name?: string;
  products: { name: string; subtitle?: string; image: string; price: number; url: string }[];
  promo?: { title: string; description: string; url: string };
  unsubscribeUrl: string; // OBLIGATORIO (CAN-SPAM + GDPR)
};
