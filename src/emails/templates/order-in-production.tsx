/**
 * PLANTILLA: order_in_production — el encargo está en preparación
 * (transaccional).
 *
 * Menciona los pasos del flujo de distribuidor (confirmación con proveedor,
 * recepción en punto de entrega, cita de recogida) y el eta por defecto
 * "~2 semanas".
 */

import { Section, Text } from "@react-email/components";
import {
  COLORS,
  BASE_FONT,
  FuEmailLayout,
  Greeting,
  Paragraph,
  DataRow,
  DataPanel,
} from "../layout";
import type { OrderVars } from "../props";

export function buildOrderInProduction(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as OrderVars;
  const name = String(v?.name ?? "").trim();
  const reference = String(v?.reference ?? "").trim();
  const eta = String(v?.eta ?? "").trim() || "~2 semanas";
  const orderUrl = v?.orderUrl ? String(v.orderUrl) : `${base}/pedidos`;

  const element = (
    <FuEmailLayout
      preview={`${reference} en preparación — confirmamos tu fragancia original con nuestro proveedor`}
      heading="Tu fragancia ya está en preparación"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Ver estado", url: orderUrl }}
      footerNote="Recibes este correo por el cambio de estado de tu encargo en fuperfumes.com."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"Tu fragancia ya está en preparación en F&U Perfumes. Gestionamos tu encargo con nuestro proveedor y coordinamos la entrega personal, siguiendo tres pasos:"}
      </Paragraph>

      <Section style={{ margin: "0 0 14px" }}>
        <Text style={{ margin: "0 0 6px", fontSize: 13.5, color: COLORS.inkSoft, fontFamily: BASE_FONT }}>
          · Confirmamos tu reserva con nuestro proveedor
        </Text>
        <Text style={{ margin: "0 0 6px", fontSize: 13.5, color: COLORS.inkSoft, fontFamily: BASE_FONT }}>
          · Recibimos tu fragancia original en nuestro punto de entrega
        </Text>
        <Text style={{ margin: 0, fontSize: 13.5, color: COLORS.inkSoft, fontFamily: BASE_FONT }}>
          · Te avisamos para coordinar tu cita de recogida
        </Text>
      </Section>

      <Paragraph>
        {`El proceso completo toma aproximadamente ${eta}. En cuanto esté lista, te avisaremos para coordinar tu cita de recogida.`}
      </Paragraph>

      <DataPanel>
        {reference ? <DataRow label="Referencia" value={reference} /> : null}
        <DataRow label="Tiempo estimado" value={eta} />
      </DataPanel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        Puedes ver el estado detallado de tu encargo desde tu cuenta, sin
        llamadas ni trámites.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: `Tu encargo está en preparación · ${reference} · F&U Perfumes`,
    element,
  };
}
