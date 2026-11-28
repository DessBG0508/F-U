/**
 * PLANTILLA: order_ready — pedido terminado, listo para recoger
 * (transaccional).
 *
 * La entrega es personal (recogida con cita), sin envíos; se coordina cita
 * respondiendo al correo o por WhatsApp.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  DataRow,
  DataPanel,
} from "../layout";
import type { OrderVars } from "../props";

export function buildOrderReady(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as OrderVars;
  const name = String(v?.name ?? "").trim();
  const reference = String(v?.reference ?? "").trim();
  const orderUrl = v?.orderUrl ? String(v.orderUrl) : `${base}/pedidos`;

  const element = (
    <FuEmailLayout
      preview={`Tu encargo ${reference} está listo — coordina tu cita de recogida`}
      heading="Tu fragancia está lista para recoger"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Ver mi pedido", url: orderUrl }}
      footerNote="Recibes este correo porque tu encargo terminó en fuperfumes.com. La entrega es personal (recogida con cita); no hacemos envíos."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"¡Buenas noticias! Tu fragancia ya está disponible para recoger en nuestro punto de entrega de F&U Perfumes, en Ciudad de México."}
      </Paragraph>

      <Paragraph>
        {"Como la entrega es personal, coordina tu cita respondiendo a este correo o escribiéndonos por WhatsApp: agendamos un horario que te convenga y te esperamos con tu pedido listo."}
      </Paragraph>

      <DataPanel>
        {reference ? <DataRow label="Referencia" value={reference} /> : null}
        <DataRow label="Estado" value="Listo para recoger" />
      </DataPanel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        Si prefieres revisar los detalles de tu pedido antes de pasar, puedes
        verlos desde tu cuenta en cualquier momento.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: `Tu pedido está listo · ${reference} · F&U Perfumes`,
    element,
  };
}
