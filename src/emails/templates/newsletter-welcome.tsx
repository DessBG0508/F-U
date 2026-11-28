/**
 * PLANTILLA: newsletter_welcome — doble opt-in del Círculo F&U
 * (transaccional).
 *
 * Nadie recibe el boletín sin pedirlo: este correo confirma el consentimiento.
 * Si el destinatario no fue quien pidió la suscripción, basta con ignorarlo.
 * confirmUrl es OBLIGATORIO — se lanza error explícito si falta.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  Panel,
} from "../layout";
import type { NewsletterWelcomeVars } from "../props";

export function buildNewsletterWelcome(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as NewsletterWelcomeVars;
  const name = String(v?.name ?? "").trim();
  const confirmUrl = String(v?.confirmUrl ?? "").trim();
  if (!confirmUrl) {
    throw new Error("newsletter_welcome: confirmUrl requerido");
  }

  const element = (
    <FuEmailLayout
      preview="Confirma tu suscripción al Círculo F&U — novedades de la selección, sin ruido"
      heading="Una última confirmación, por favor"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Confirmar mi suscripción", url: confirmUrl }}
      footerNote="Recibes este correo porque alguien — esperamos que tú — pidió suscribirse al boletín en fuperfumes.com."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"Para completar tu alta en el Círculo F&U necesitamos que confirmes tu correo. Funciona con doble opt-in: nadie recibe el boletín sin haberlo pedido expresamente."}
      </Paragraph>

      <Panel>
        ¿No fuiste tú? Ignora este mensaje y no registraremos ningún
        consentimiento — tu correo queda fuera de la lista, sin preguntas.
      </Panel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        Al confirmar recibirás las novedades de F&U: fragancias originales por
        encargo, relotes y aperturas de cupo. Frecuencia baja, cero ruido, baja
        en un clic cuando quieras.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: "Confirma tu suscripción al Círculo F&U",
    element,
  };
}
