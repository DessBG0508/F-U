/**
 * PLANTILLA: arco_request — confirmación de solicitud ARCO (transaccional).
 *
 * Derechos Acceso/Rectificación/Cancelación/Oposición (LFPDPPP). Mapea el
 * tipo a su etiqueta en español con fallback defensivo al valor crudo.
 * Muestra fecha de recepción y SLA de respuesta.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  Panel,
} from "../layout";
import type { ArcoRequestVars } from "../props";

const ARCO_LABELS: Record<string, string> = {
  ACCESS: "Acceso",
  RECTIFY: "Rectificación",
  CANCEL: "Cancelación",
  OPPOSE: "Oposición",
};

export function buildArcoRequest(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as ArcoRequestVars;
  const name = String(v?.name ?? "").trim();
  const rawType = String(v?.type ?? "").trim();
  const typeLabel =
    ARCO_LABELS[rawType.toUpperCase()] || (rawType || "solicitud ARCO");
  const receivedAt = String(v?.receivedAt ?? "").trim();
  const slaDays = String(v?.slaDays ?? 3);

  const element = (
    <FuEmailLayout
      preview={`Tu solicitud ARCO (${typeLabel}) quedó registrada — respuesta en ${slaDays} días`}
      heading="Hemos recibido tu solicitud"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Ir a mi cuenta", url: `${base}/cuenta` }}
      footerNote="Confirmación del ejercicio de tus derechos ARCO conforme a la LFPDPPP. No es una comunicación comercial."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {`Confirmamos la recepción de tu solicitud de ${typeLabel} sobre tus datos personales. La registramos en nuestro sistema${receivedAt ? ` el ${receivedAt}` : ""}.`}
      </Paragraph>

      <Panel>
        {`Solicitud recibida el ${receivedAt || "—"} · SLA de respuesta: ${slaDays} días (72 h), conforme a LFPDPPP Art. 28.`}
      </Panel>

      <Paragraph>
        {"Siguientes pasos: verificaremos tu identidad con los datos de tu cuenta y te responderemos por correo dentro del plazo. Si tu solicitud requiere documentación adicional, te lo pediremos por este mismo medio."}
      </Paragraph>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        Puedes consultar el estado de tus solicitudes desde tu cuenta en
        cualquier momento.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: "Confirmación de tu solicitud ARCO · F&U Perfumes",
    element,
  };
}
