/**
 * Estados de pedido — F&U Perfumes (fuente única server/client safe).
 *
 * Ciclo por transferencia:
 *   pendiente_pago → comprobante_subido → pago_confirmado → en_produccion
 *   (preparación con proveedor) → en_taller (recepción en punto de entrega)
 *   → listo → entregado          (+ pago_rechazado → reintento)
 * Ciclo clásico (efectivo u órdenes antiguas):
 *   POR_ENCARGO → EN_TALLER → LISTO → ENTREGADO
 */

export const STATUS_LABEL: Record<string, string> = {
  POR_ENCARGO: "Por encargo",
  pendiente_pago: "Pendiente de pago",
  comprobante_subido: "Comprobante enviado",
  pago_rechazado: "Pago rechazado",
  pago_confirmado: "Pago confirmado",
  en_produccion: "En preparación",
  EN_TALLER: "En punto de entrega",
  LISTO: "Listo para recoger",
  ENTREGADO: "Entregado",
};

export const STATUS_STYLE: Record<string, string> = {
  POR_ENCARGO: "bg-[#f3e8d8] text-[#8b6f47] border-[#d9c3a3]",
  pendiente_pago: "bg-[#f3e8d8] text-[#8b6f47] border-[#d9c3a3]",
  comprobante_subido: "bg-[#e8eef3] text-[#4a6a86] border-[#b9cedf]",
  pago_rechazado: "bg-destructive/10 text-destructive border-destructive/30",
  pago_confirmado: "bg-[#e9f0e6] text-[#4f7247] border-[#bdd3b6]",
  en_produccion: "bg-[#e8eef3] text-[#4a6a86] border-[#b9cedf]",
  EN_TALLER: "bg-[#e8eef3] text-[#4a6a86] border-[#b9cedf]",
  LISTO: "bg-[#e9f0e6] text-[#4f7247] border-[#bdd3b6]",
  ENTREGADO: "bg-ink/8 text-ink/70 border-ink/15",
};

/** Orden del ciclo para selects del panel (transferencia + clásico). */
export const STATUS_FLOW = [
  "pendiente_pago",
  "comprobante_subido",
  "pago_rechazado",
  "pago_confirmado",
  "en_produccion",
  "EN_TALLER",
  "LISTO",
  "ENTREGADO",
] as const;

export const ORDER_STATUSES = [
  "POR_ENCARGO",
  ...STATUS_FLOW,
] as const;

/** Estados en los que el cliente aún debe actuar con su pago. */
export const PAYABLE_STATES = [
  "pendiente_pago",
  "comprobante_subido",
  "pago_rechazado",
] as const;
