/**
 * PLANTILLA: payment_rejected — comprobante no válido (transaccional).
 *
 * Tono empático, sin culpas: se explica el motivo, se genera una referencia
 * nueva de validación y se aclara que la reserva sigue intacta.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  Panel,
} from "../layout";
import type { PaymentRejectedVars } from "../props";

export function buildPaymentRejected(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as PaymentRejectedVars;
  const name = String(v?.name ?? "").trim();
  const reference = String(v?.reference ?? "").trim();
  const reason = String(v?.reason ?? "").trim();
  const retryUrl = v?.retryUrl ? String(v.retryUrl) : `${base}/pedidos`;

  const element = (
    <FuEmailLayout
      preview={`No pudimos validar el pago de ${reference} — tu reserva sigue intacta`}
      heading="No hemos podido validar tu pago"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Subir comprobante de nuevo", url: retryUrl }}
      footerNote="Recibes este correo porque el comprobante de tu encargo no pasó la validación en fuperfumes.com. Es un aviso único por intento."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"Revisamos personalmente el comprobante de tu encargo y esta vez no pudimos validarlo. No te preocupes: "}
        <strong>{"tu reserva sigue reservada para ti"}</strong>
        {" y tu reserva con nuestro proveedor no se pierde."}
      </Paragraph>

      {reason ? (
        <Panel>
          <strong>{"Motivo: "}</strong>
          {reason}
        </Panel>
      ) : null}

      <Paragraph>
        {"Para reintentarlo generamos una "}
        <strong>{"referencia nueva de validación"}</strong>
        {": sube el comprobante correcto desde tu cuenta y quedará asociado a esta misma reserva. En cuanto llegue, lo revisamos de nuevo con gusto."}
      </Paragraph>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        Si tienes cualquier duda sobre el motivo, escríbenos a
        atencion@fuperfumes.com — lo resolvemos contigo personalmente, sin
        trámites.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: `Pago rechazado · ${reference} · F&U Perfumes`,
    element,
  };
}
