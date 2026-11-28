/**
 * PLANTILLA: welcome — email de bienvenida tras el registro.
 * Incluye verificación de correo (emailVerifiedAt) si hay token activo.
 *
 * PATRÓN DE REFERENCIA para el resto de plantillas:
 * export function buildXxx(vars, base, unsub): { subject, element }
 */

import { Section, Text } from "@react-email/components";
import {
  COLORS,
  BASE_FONT,
  FuEmailLayout,
  Greeting,
  Paragraph,
  Panel,
} from "../layout";
import type { WelcomeVars } from "../props";

export function buildWelcome(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as WelcomeVars;
  const name = String(v?.name ?? "").trim();
  const verifyUrl = v?.verifyUrl ? String(v.verifyUrl) : undefined;

  const element = (
    <FuEmailLayout
      preview="Bienvenida al círculo F&U — fragancias originales, por encargo"
      heading="Bienvenida al universo que enamora"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={
        verifyUrl
          ? { label: "Confirmar mi correo", url: verifyUrl }
          : { label: "Explorar la colección", url: `${base}/` }
      }
      footerNote="Recibes este correo porque creaste una cuenta en fuperfumes.com. Nunca compartimos tus datos."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        Tu cuenta en <strong>F&amp;U Perfumes</strong> ya está creada. Bienvenida
        a la perfumería selectiva: fragancias originales de marcas de terceros,
        disponibles por encargo y entregadas personalmente (recogida con cita).
      </Paragraph>

      {verifyUrl ? (
        <Panel>
          Confirma tu correo con el botón de arriba para activar todas las
          funciones de tu cuenta. El enlace expira en 24 horas.
        </Panel>
      ) : null}

      <Paragraph>
        Lo que puedes hacer desde tu cuenta:
      </Paragraph>
      <Section style={{ margin: "0 0 14px" }}>
        <Text style={{ margin: "0 0 6px", fontSize: 13.5, color: COLORS.inkSoft, fontFamily: BASE_FONT }}>
          · Reservar fragancias por encargo (2 semanas de anticipación)
        </Text>
        <Text style={{ margin: "0 0 6px", fontSize: 13.5, color: COLORS.inkSoft, fontFamily: BASE_FONT }}>
          · Subir el comprobante de tu transferencia y seguir el estado
        </Text>
        <Text style={{ margin: 0, fontSize: 13.5, color: COLORS.inkSoft, fontFamily: BASE_FONT }}>
          · Guardar tu wishlist y recibir novedades de F&U
        </Text>
      </Section>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        ¿Dudas sobre tu encargo? Escríbenos a atencion@fuperfumes.com — nuestro
        equipo responde personalmente.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: "Bienvenida a F&U Perfumes — confirma tu correo",
    element,
  };
}
