/**
 * PLANTILLA: account_cancelled — cancelación de cuenta por derecho ARCO
 * (transaccional, sin CTA).
 *
 * La cuenta queda inaccesible; los datos se bloquean bajo restricción y se
 * anonimizan definitivamente a los 90 días (fecha ya formateada en vars).
 * Se puede retractar por correo antes de esa fecha.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  Panel,
} from "../layout";
import type { AccountCancelledVars } from "../props";

export function buildAccountCancelled(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as AccountCancelledVars;
  const name = String(v?.name ?? "").trim();
  const deadline = String(v?.deadline ?? "").trim() || "la fecha indicada";

  const element = (
    <FuEmailLayout
      preview="Confirmación de cancelación de cuenta — tus datos se anonimizarán definitivamente"
      heading="Tu cuenta ha sido cancelada"
      baseUrl={base}
      unsubscribeUrl={unsub}
      footerNote="Confirmación del ejercicio de tu derecho de cancelación (ARCO) conforme a la LFPDPPP. No es una comunicación comercial."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"Confirmamos la cancelación de tu cuenta por ejercicio de tu derecho ARCO de cancelación. A partir de ahora ya no es posible iniciar sesión con tus credenciales."}
      </Paragraph>

      <Paragraph>
        {"Tus datos personales quedan bloqueados bajo restricción de tratamiento (sin usos nuevos) y serán anonimizados de forma definitiva el "}
        <strong>{deadline}</strong>
        {" — 90 días después de la solicitud."}
      </Paragraph>

      <Panel>
        {`¿Te retractas? Envía un correo a atencion@fuperfumes.com antes del ${deadline} y detendremos la anonimización para restaurar tu cuenta.`}
      </Panel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        {"Gracias por haber formado parte del círculo de F&U Perfumes. Si en el futuro quieres una fragancia por encargo, estaremos encantados de recibirte."}
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: "Confirmación de cancelación de cuenta · F&U Perfumes",
    element,
  };
}
