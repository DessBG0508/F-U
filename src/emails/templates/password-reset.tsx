/**
 * PLANTILLA: password_reset — restablecimiento de contraseña
 * (transaccional).
 *
 * Enlace de un solo uso con expiración (default 30 min). Si el destinatario
 * no pidió el cambio, basta con ignorar el correo. resetUrl es OBLIGATORIO —
 * error explícito si falta.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  Panel,
} from "../layout";
import type { PasswordResetVars } from "../props";

export function buildPasswordReset(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as PasswordResetVars;
  const name = String(v?.name ?? "").trim();
  const resetUrl = String(v?.resetUrl ?? "").trim();
  if (!resetUrl) {
    throw new Error("password_reset: resetUrl requerido");
  }
  const expiresMin = String(v?.expiresInMin ?? 30);

  const element = (
    <FuEmailLayout
      preview="Solicitud de restablecimiento de contraseña — el enlace expira pronto"
      heading="Restablecer contraseña"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Crear nueva contraseña", url: resetUrl }}
      footerNote="Recibes este correo porque alguien solicitó restablecer la contraseña de tu cuenta en fuperfumes.com."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        Alguien solicitó restablecer la contraseña de tu cuenta. Si fuiste
        tú, crea una contraseña nueva con el botón de arriba y vuelve a
        entrar con normalidad.
      </Paragraph>

      <Panel>
        {`El enlace expira en ${expiresMin} minutos y solo puede usarse una vez.`}
      </Panel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        ¿No fuiste tú? Ignora este mensaje: tu contraseña actual sigue
        funcionando y nada cambia en tu cuenta.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: "Restablece tu contraseña · F&U Perfumes",
    element,
  };
}
