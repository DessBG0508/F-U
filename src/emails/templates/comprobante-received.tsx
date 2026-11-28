/**
 * PLANTILLA: comprobante_received — comprobante de pago recibido
 * (transaccional).
 *
 * El equipo de F&U valida cada pago personalmente; el cliente sigue el estado desde
 * su cuenta.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  DataRow,
  DataPanel,
} from "../layout";
import type { ComprobanteVars } from "../props";

export function buildComprobanteReceived(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as ComprobanteVars;
  const name = String(v?.name ?? "").trim();
  const reference = String(v?.reference ?? "").trim();
  const orderUrl = v?.orderUrl ? String(v.orderUrl) : `${base}/pedidos`;

  const element = (
    <FuEmailLayout
      preview={`Comprobante de ${reference} recibido — lo validamos personalmente`}
      heading="Hemos recibido tu comprobante"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Seguir mi pedido", url: orderUrl }}
      footerNote="Recibes este correo porque subiste un comprobante de pago en fuperfumes.com. Nunca te pediremos datos de tarjeta."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        Recibimos el comprobante de tu transferencia. En F&U revisamos
        y validamos cada pago personalmente — en cuanto confirmemos la
        operación te avisaremos por correo y tu encargo entrará en
        preparación.
      </Paragraph>

      <DataPanel>
        {reference ? <DataRow label="Referencia" value={reference} /> : null}
        <DataRow label="Estado" value="Comprobante en revisión" />
      </DataPanel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        Puedes seguir el estado de tu pedido en cualquier momento desde tu
        cuenta. ¿Dudas? Escríbenos a atencion@fuperfumes.com.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: `Comprobante recibido · ${reference} · F&U Perfumes`,
    element,
  };
}
