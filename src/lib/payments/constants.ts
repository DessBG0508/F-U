/**
 * Constantes del flujo de pagos — seguras para cliente y servidor.
 * (provider.ts las re-exporta; los componentes cliente SIEMPRE importan
 * desde aquí para no arrastrar la capa de datos al bundle del navegador.)
 */

export const COMPROBANTE_DEADLINE_HOURS = 72;
export const MAX_COMPROBANTE_MB = 5;
export const MAX_COMPROBANTE_BYTES = MAX_COMPROBANTE_MB * 1024 * 1024;

/**
 * Política de pago F&U: SIEMPRE se paga un anticipo al confirmar la reserva
 * y el resto se liquida al momento de la entrega personal.
 * Anticipo mínimo: 50% del total del pedido (sin excepciones).
 */
export const DEPOSIT_RATE = 0.5;

/** Anticipo (50%) a transferir al confirmar la reserva, redondeado a centavos. */
export const depositAmount = (orderTotal: number): number =>
  Math.round(orderTotal * DEPOSIT_RATE * 100) / 100;

/** Saldo que se paga al momento de la entrega personal. */
export const remainingAmount = (orderTotal: number): number =>
  Math.max(0, Math.round((orderTotal - depositAmount(orderTotal)) * 100) / 100);

/** Tipos MIME aceptados para el comprobante. */
export const COMPROBANTE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
] as const;
