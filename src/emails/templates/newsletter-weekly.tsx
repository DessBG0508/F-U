/**
 * PLANTILLA: newsletter_weekly — boletín semanal de F&U Perfumes (MARKETING).
 *
 * · Requiere enlace de baja: `unsub` llega como 3er argumento y el pie del
 *   layout lo renderiza automáticamente (CAN-SPAM + GDPR).
 * · Hasta 6 productos (recomendación editorial: enviar <= 4 para no pesar
 *   el correo).
 * · Las URLs de imagen llegan absolutas desde vars; nunca se construyen
 *   rutas relativas aquí.
 */

import { Section, Text } from "@react-email/components";
import {
  COLORS,
  BASE_FONT,
  BRAND_FONT,
  FuEmailLayout,
  Greeting,
  Paragraph,
  Panel,
  mxn,
} from "../layout";
import type { NewsletterWeeklyVars } from "../props";

export function buildNewsletterWeekly(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as NewsletterWeeklyVars;
  const name = String(v?.name ?? "").trim();
  const products = (
    Array.isArray(v?.products) ? v.products : []
  ) as unknown as Record<string, unknown>[];
  const promo = v?.promo as unknown as Record<string, unknown> | undefined;
  const promoTitle = promo ? String(promo?.title ?? "").trim() : "";
  const promoDesc = promo ? String(promo?.description ?? "").trim() : "";
  const promoUrl = promo && promo?.url ? String(promo.url) : "";
  const unsubUrl =
    (unsub && String(unsub).trim()) ||
    (v?.unsubscribeUrl ? String(v.unsubscribeUrl).trim() : "") ||
    undefined;

  const element = (
    <FuEmailLayout
      preview="Novedades de F&U: fragancias originales por encargo, relotes y aperturas de cupo"
      heading="Lo nuevo de la selección F&U esta semana"
      baseUrl={base}
      unsubscribeUrl={unsubUrl}
      footerNote="F&U Perfumes · fragancias originales por encargo · entrega personal (recogida con cita), sin envíos · Ciudad de México."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"Esto es lo nuevo de la selección F&U esta semana: fragancias originales de perfumería selectiva, disponibles por encargo. Si algo te llama la atención, reserva pronto — los cupos de cada lote son limitados."}
      </Paragraph>

      {products.slice(0, 6).map((p, i) => {
        const pName = String(p?.name ?? "");
        const pSubtitle = String(p?.subtitle ?? "").trim();
        const pImage = String(p?.image ?? "").trim();
        const pPrice = Number(p?.price ?? 0);
        const pUrl = String(p?.url ?? base);
        return (
          <Section key={`prod-${i}`} style={{ margin: "0 0 22px" }}>
            {pImage ? (
              <img
                src={pImage}
                width={520}
                height={200}
                alt={pName}
                style={{
                  width: "100%",
                  height: 200,
                  objectFit: "cover",
                  borderRadius: 12,
                  border: `1px solid ${COLORS.border}`,
                }}
              />
            ) : null}
            <Text
              style={{
                margin: "12px 0 2px",
                fontSize: 16,
                color: COLORS.ink,
                fontFamily: BRAND_FONT,
              }}
            >
              {pName}
            </Text>
            {pSubtitle ? (
              <Text
                style={{
                  margin: "0 0 4px",
                  fontSize: 12.5,
                  color: COLORS.muted,
                  fontFamily: BASE_FONT,
                }}
              >
                {pSubtitle}
              </Text>
            ) : null}
            <Text
              style={{
                margin: "0 0 6px",
                fontSize: 13.5,
                color: COLORS.ink,
                fontFamily: BASE_FONT,
                fontWeight: 600,
              }}
            >
              {mxn(pPrice)}
            </Text>
            <a
              href={pUrl}
              style={{
                fontSize: 11.5,
                color: COLORS.gold,
                textDecoration: "underline",
                fontFamily: BASE_FONT,
                letterSpacing: 1,
              }}
            >
              Ver fragancia
            </a>
          </Section>
        );
      })}

      {promo && promoTitle ? (
        <Panel>
          <strong>{promoTitle}</strong>
          {promoDesc ? ` — ${promoDesc}` : ""}
          {promoUrl ? (
            <>
              {" "}
              <a
                href={promoUrl}
                style={{ color: COLORS.gold, textDecoration: "underline" }}
              >
                Ver promo
              </a>
            </>
          ) : null}
        </Panel>
      ) : null}

      <Paragraph style={{ fontSize: 10.5, color: COLORS.muted, marginTop: 8 }}>
        Si prefieres no recibir más novedades, puedes darte de baja con el
        enlace del pie — se aplicará de inmediato (CAN-SPAM · GDPR).
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: "Novedades de la selección · F&U Perfumes",
    element,
  };
}
