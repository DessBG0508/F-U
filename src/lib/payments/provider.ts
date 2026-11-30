/**
 * Proveedores de pago — F&U Perfumes (arquitectura híbrida).
 *
 * Interfaz abstracta PaymentProvider con dos implementaciones activas:
 *  · TransferPaymentProvider  — transferencia bancaria con validación
 *    manual por admin (la actual, modelo "por encargo").
 *  · StripePaymentProvider / MercadoPagoPaymentProvider — STUBS para
 *    tarjeta futura. Nunca almacenan datos de tarjeta: la tokenización
 *    es 100% externa al sitio (PCI-DSS del PSP).
 *
 * Para agregar tarjeta real basta con implementar `createPayment` y
 * `processPayment` de uno de los stubs y activarlo en el registro.
 */

import {
  createPayment,
  generatePaymentReference,
  listPaymentMethods,
  type RowOrder,
  type RowPayment,
  type RowPaymentMethod,
} from "@/lib/data";
import {
  COMPROBANTE_DEADLINE_HOURS,
  COMPROBANTE_MIME_TYPES,
  MAX_COMPROBANTE_BYTES,
  MAX_COMPROBANTE_MB,
  DEPOSIT_RATE,
  depositAmount,
  remainingAmount,
} from "@/lib/payments/constants";

/* Constantes compartidas (re-export server-safe para rutas API) */
export {
  COMPROBANTE_DEADLINE_HOURS,
  COMPROBANTE_MIME_TYPES,
  MAX_COMPROBANTE_BYTES,
  MAX_COMPROBANTE_MB,
  DEPOSIT_RATE,
  depositAmount,
  remainingAmount,
};

export type TransferInstructions = {
  reference: string; // FU-XXXXXX — concepto único de la transferencia
  amount: number;
  currency: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  clabe: string;
  swift: string;
  instructions: string;
  expiresAt: string; // ISO — 72 h para subir el comprobante
};

/* ---------- Contrato abstracto ---------- */

export type PaymentCreationContext = {
  order: RowOrder;
  /** Id de la cuenta bancaria elegida (transferencia) o del PSP (tarjeta). */
  methodId?: string | null;
};

export type PaymentCreationResult =
  | { ok: true; payment: RowPayment; instructions?: TransferInstructions }
  | { ok: false; error: string };

export interface PaymentProvider {
  /** Id canónico: transferencia | stripe | mercadopago … */
  readonly id: string;
  readonly label: string;
  /** ¿Está operativo? (los stubs devuelven false → "próximamente") */
  available(): boolean;
  /** Crea el registro de pago al confirmar el checkout. */
  createPayment(ctx: PaymentCreationContext): Promise<PaymentCreationResult>;
  /**
   * Ejecuta el cobro. En transferencia no aplica en checkout (el cliente
   * sube comprobante y el admin valida); en tarjeta será la llamada al PSP.
   */
  processPayment(ctx: PaymentCreationContext): Promise<PaymentCreationResult>;
}

/* ---------- Implementación: TRANSFERENCIA ---------- */

export class TransferPaymentProvider implements PaymentProvider {
  readonly id = "transferencia";
  readonly label = "Transferencia bancaria";

  available(): boolean {
    return true;
  }

  async createPayment(
    ctx: PaymentCreationContext
  ): Promise<PaymentCreationResult> {
    const method = await pickTransferAccount(ctx.methodId);

    const reference = await generatePaymentReference();
    const expiresAt = new Date(
      Date.now() + COMPROBANTE_DEADLINE_HOURS * 60 * 60 * 1000
    ).toISOString();

    // Sin cuentas activas aún se crea el pago: el checkout muestra los
    // datos bancarios de respaldo (site_settings.payments.bank) mientras
    // F&U Perfumes configura sus cuentas en /admin/pagos.
    // Política F&U: el pago que confirma la reserva es el ANTICIPO del 50%
    // — el 50% restante se liquida al momento de la entrega personal.
    const payment = await createPayment({
      orderId: ctx.order.id,
      methodId: method?.id ?? null,
      amount: depositAmount(ctx.order.total),
      currency: "MXN",
      reference,
      attempt: 1,
      expiresAt,
    });

    return {
      ok: true,
      payment,
      instructions: instructionsFor(
        payment,
        method ?? {
          id: "",
          bankName: "",
          accountHolder: "",
          accountNumber: "",
          clabe: "",
          swift: "",
          instructions: "",
          isActive: true,
          displayOrder: 0,
          createdAt: "",
          updatedAt: "",
        }
      ),
    };
  }

  /** La transferencia no cobra en checkout: el pago se valida manualmente. */
  async processPayment(): Promise<PaymentCreationResult> {
    return {
      ok: false,
      error:
        "La transferencia se confirma manualmente: sube tu comprobante y el equipo de F&U lo validará.",
    };
  }
}

/* ---------- STUBS: tarjeta (próximamente) ---------- */

function unavailableMessage(): string {
  return "El pago con tarjeta estará disponible próximamente. Por ahora usa transferencia bancaria.";
}

/**
 * STUB Stripe — NO implementado todavía. Cuando se active:
 *  · createPayment crea el PaymentIntent / Checkout Session
 *  · processPayment confirma el cobro con el token del PSP
 *  · NUNCA pasa por aquí un número de tarjeta (tokenización externa,
 *    PCI-DSS lo gestiona Stripe).
 */
export class StripePaymentProvider implements PaymentProvider {
  readonly id = "stripe";
  readonly label = "Tarjeta (Stripe)";

  available(): boolean {
    return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  }

  async createPayment(): Promise<PaymentCreationResult> {
    return { ok: false, error: unavailableMessage() };
  }

  async processPayment(): Promise<PaymentCreationResult> {
    return { ok: false, error: unavailableMessage() };
  }
}

/** STUB MercadoPago — NO implementado todavía. */
export class MercadoPagoPaymentProvider implements PaymentProvider {
  readonly id = "mercadopago";
  readonly label = "Tarjeta (Mercado Pago)";

  available(): boolean {
    return Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN?.trim());
  }

  async createPayment(): Promise<PaymentCreationResult> {
    return { ok: false, error: unavailableMessage() };
  }

  async processPayment(): Promise<PaymentCreationResult> {
    return { ok: false, error: unavailableMessage() };
  }
}

/* ---------- Registro de proveedores ---------- */

const PROVIDERS: Record<string, PaymentProvider> = {
  transferencia: new TransferPaymentProvider(),
  stripe: new StripePaymentProvider(),
  mercadopago: new MercadoPagoPaymentProvider(),
};

export function getPaymentProvider(id: string): PaymentProvider | null {
  return PROVIDERS[id] ?? null;
}

export function listPaymentProviders(): {
  id: string;
  label: string;
  available: boolean;
}[] {
  return Object.values(PROVIDERS).map((p) => ({
    id: p.id,
    label: p.label,
    available: p.available(),
  }));
}

/* ---------- Helpers ---------- */

/** Cuenta bancaria activa elegida (o la primera por display_order). */
export async function pickTransferAccount(
  methodId?: string | null
): Promise<RowPaymentMethod | null> {
  const accounts = await listPaymentMethods(false);
  if (methodId) {
    const found = accounts.find((a) => a.id === methodId);
    if (found) return found;
  }
  return accounts[0] ?? null;
}

export function instructionsFor(
  payment: RowPayment,
  method: RowPaymentMethod
): TransferInstructions {
  return {
    reference: payment.reference,
    amount: payment.amount,
    currency: payment.currency,
    bankName: method.bankName,
    accountHolder: method.accountHolder,
    accountNumber: method.accountNumber,
    clabe: method.clabe,
    swift: method.swift,
    instructions: method.instructions,
    expiresAt: payment.expiresAt,
  };
}

/** ¿La forma de pago elegida en checkout es transferencia? */
export function isTransferMethodLabel(label?: string | null): boolean {
  if (!label) return false;
  return label.trim().toLowerCase().includes("transfer");
}
