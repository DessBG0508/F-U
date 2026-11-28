/**
 * PLANTILLA: payment_confirmed — pago validado, entra en preparación
 * (transaccional).
 *
 * El equipo de F&U confirmó el pago personalmente; la reserva se confirma con
 * el proveedor (~2 semanas) y después se coordina la recogida con cita.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  DataRow,
  DataPanel,
  mxn,
} from "../layout";
import type { OrderVars } from "../props";

export function buildPaymentConfirmed(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as OrderVars;
  const name = String(v?.name ?? "").trim();
  const reference = String(v?.reference ?? "").trim();
  const eta = String(v?.eta ?? "").trim() || "~2 semanas";
  const orderUrl = v?.orderUrl ? String(v.orderUrl) : `${base}/pedidos`;
  const total =
    v?.total != null && !Number.isNaN(Number(v.total)) ? Number(v.total) : undefined;

  const element = (
    <FuEmailLayout
      preview={`Pago de ${reference} confirmado — tu fragancia entra en preparación`}
      heading="Pago confirmado — ¡tu fragancia está en camino!"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Seguir mi pedido", url: orderUrl }}
      footerNote="Recibes este correo por la confirmación de pago de tu encargo en fuperfumes.com."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"¡Gracias! Validamos personalmente tu anticipo (50% del total) y tu encargo "}
        {reference ? <strong>{reference}</strong> : null}
        {" acaba de entrar en preparación."}
        {total != null ? ` Anticipo confirmado: ${mxn(total)}.` : ""}
      </Paragraph>

      <Paragraph>
        {`A partir de ahora confirmamos tu reserva con nuestro proveedor: tu fragancia original estará lista en aproximadamente ${eta}. Cuando esté, coordinamos contigo la entrega personal (recogida con cita) — sin envíos. El 50% restante se paga al momento de la entrega.`}
      </Paragraph>

      <DataPanel>
        {reference ? <DataRow label="Referencia" value={reference} /> : null}
        <DataRow label="Tiempo estimado" value={eta} />
        {total != null ? <DataRow label="Anticipo pagado (50%)" value={mxn(total)} /> : null}
        <DataRow label="Restante al entregar" value="50% del total" />
      </DataPanel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        Puedes seguir el estado de tu pedido en cualquier momento desde tu
        cuenta. ¿Dudas? Escríbenos a atencion@fuperfumes.com.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: `Pago confirmado · ${reference} · F&U Perfumes`,
    element,
  };
}
