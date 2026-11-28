/**
 * LAYOUT COMPARTIDO DE EMAILS — F&U Perfumes.
 *
 * Compatibilidad Gmail · Outlook · Apple Mail:
 *  · 100% tablas (role="presentation") con estilos INLINE — Outlook
 *    ignora <style> parcialmente y las CSS variables no existen.
 *  · DARK/LIGHT: colores claros inline + bloque <style> con
 *    @media (prefers-color-scheme: dark) que sobreescribe clases
 *    (Gmail iOS/Apple Mail lo respetan; Outlook desktop queda light).
 *  · Meta color-scheme para que el chrome del cliente pinte acorde.
 *  · Fuentes: Georgia (serif marca) con fallback Helvetica/Arial.
 *
 * Pie CAN-SPAM/GDPR: dirección física del punto de entrega + enlace de baja en
 * TODO email de marketing (obligatorio). Los transaccionales llevan
 * enlace a "preferencias" (más discreto pero presente).
 */

import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { ReactNode } from "react";

/* Paleta de marca (misma que la web: pearl · ink · gold) */
export const COLORS = {
  pearl: "#f7f3ec",
  pearlDeep: "#efe8db",
  card: "#ffffff",
  ink: "#2a1f26",
  inkSoft: "#4a4148",
  muted: "#8d8378",
  gold: "#b89968",
  goldSoft: "#d4bb92",
  border: "#e8e0d2",
  darkBg: "#171117",
  darkCard: "#221a22",
  darkText: "#efe6e0",
  darkMuted: "#a89c9c",
  darkBorder: "#3a2f3a",
} as const;

export const BASE_FONT = "Helvetica, Arial, sans-serif";
export const BRAND_FONT = "Georgia, 'Times New Roman', serif";

/* Moneda única del sitio: pesos mexicanos — igual que formatMXN en la web. */
const mxn = (n: number) => `$${Number(n ?? 0).toLocaleString("es-MX")} MXN`;
export { mxn };

export type FuEmailLayoutProps = {
  /** Texto de vista previa (preheader) — máx ~80 caracteres */
  preview: string;
  /** Encabezado serif de la marca */
  heading: string;
  children: ReactNode;
  /** Base absoluta del sitio (la inyecta renderEmail desde env) */
  baseUrl: string;
  /** Botón principal (opcional) */
  cta?: { label: string; url: string };
  /** Nota legal adicional antes del pie */
  footerNote?: string;
  /** Enlace de baja — OBLIGATORIO en marketing */
  unsubscribeUrl?: string;
};

export function FuEmailLayout({
  preview,
  heading,
  baseUrl,
  children,
  cta,
  footerNote,
  unsubscribeUrl,
}: FuEmailLayoutProps) {
  return (
    <Html lang="es">
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style>{`
          :root { color-scheme: light dark; supported-color-schemes: light dark; }
          @media (prefers-color-scheme: dark) {
            .fu-body { background-color: ${COLORS.darkBg} !important; }
            .fu-card { background-color: ${COLORS.darkCard} !important; border-color: ${COLORS.darkBorder} !important; }
            .fu-heading { color: ${COLORS.darkText} !important; }
            .fu-text { color: ${COLORS.darkText} !important; }
            .fu-muted { color: ${COLORS.darkMuted} !important; }
            .fu-panel { background-color: #2b2230 !important; }
            .fu-cta { color: ${COLORS.darkCard} !important; }
          }
        `}</style>
      </Head>
      <Preview>{preview}</Preview>
      <Body
        className="fu-body"
        style={{
          backgroundColor: COLORS.pearl,
          margin: 0,
          padding: "28px 12px",
          fontFamily: BASE_FONT,
        }}
      >
        <Container
          style={{
            maxWidth: 520,
            margin: "0 auto",
            backgroundColor: COLORS.card,
            borderRadius: 18,
            border: `1px solid ${COLORS.border}`,
            padding: "36px 34px 28px",
          }}
          className="fu-card"
        >
          {/* Marca */}
          <Text
            style={{
              margin: 0,
              fontSize: 12,
              letterSpacing: 4,
              color: COLORS.gold,
              fontFamily: BASE_FONT,
              fontWeight: 600,
            }}
          >
            F&amp;U&nbsp;PERFUMES
          </Text>
          <Text
            className="fu-heading"
            style={{
              margin: "16px 0 6px",
              fontSize: 24,
              lineHeight: 1.25,
              color: COLORS.ink,
              fontFamily: BRAND_FONT,
              fontWeight: 400,
            }}
          >
            {heading}
          </Text>
          <Section style={{ marginTop: 14 }}>{children}</Section>

          {cta ? (
            <Section style={{ marginTop: 22, textAlign: "center" }}>
              <Button
                href={cta.url}
                style={{
                  backgroundColor: COLORS.ink,
                  color: COLORS.pearl,
                  borderRadius: 999,
                  padding: "12px 28px",
                  fontSize: 13,
                  fontFamily: BASE_FONT,
                  textDecoration: "none",
                  display: "inline-block",
                }}
              >
                {cta.label}
              </Button>
              <Text className="fu-muted" style={{ fontSize: 10.5, color: COLORS.muted, marginTop: 12 }}>
                Si el botón no funciona, copia este enlace en tu navegador:{" "}
                <span style={{ wordBreak: "break-all" }}>{cta.url}</span>
              </Text>
            </Section>
          ) : null}

          <Hr style={{ borderColor: COLORS.border, marginTop: 26 }} />
          {footerNote ? (
            <Text className="fu-muted" style={{ fontSize: 11.5, color: COLORS.muted, lineHeight: 1.6 }}>
              {footerNote}
            </Text>
          ) : null}
          <Text
            className="fu-muted"
            style={{ fontSize: 10.5, color: COLORS.muted, lineHeight: 1.6, marginTop: 6 }}
          >
            Entrega personal · Recogida con cita · Por encargo, sin envíos · atencion@fuperfumes.com
            <br />
            F&amp;U Perfumes, Ciudad de México, México — puedes gestionar tus
            comunicaciones:{" "}
            {unsubscribeUrl ? (
              <a href={unsubscribeUrl} style={{ color: COLORS.gold, textDecoration: "underline" }}>
                darme de baja del boletín
              </a>
            ) : (
              <a href={`${baseUrl}/cuenta`} style={{ color: COLORS.gold, textDecoration: "underline" }}>
                preferencias de correo
              </a>
            )}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

/* ---------- Bloques reutilizables ---------- */

export function Paragraph(props: { children: ReactNode; style?: Record<string, string | number> }) {
  return (
    <Text
      className="fu-text"
      style={{
        margin: "0 0 14px",
        fontSize: 14,
        lineHeight: 1.7,
        color: COLORS.inkSoft,
        fontFamily: BASE_FONT,
        ...props.style,
      }}
    >
      {props.children}
    </Text>
  );
}

/** Panel destacado (motivos, notas, códigos) */
export function Panel(props: { children: ReactNode }) {
  return (
    <Section
      className="fu-panel"
      style={{
        backgroundColor: COLORS.pearl,
        borderLeft: `3px solid ${COLORS.gold}`,
        borderRadius: 10,
        padding: "12px 16px",
        margin: "0 0 14px",
      }}
    >
      <Text
        style={{
          margin: 0,
          fontSize: 13.5,
          lineHeight: 1.6,
          color: COLORS.inkSoft,
          fontFamily: BASE_FONT,
        }}
      >
        {props.children}
      </Text>
    </Section>
  );
}

/** Tabla de datos clave (banco, pedido, etc.) */
export function DataRow(props: { label: string; value: ReactNode }) {
  return (
    <tr>
      <td
        className="fu-muted"
        style={{ padding: "5px 0", fontSize: 12.5, color: COLORS.muted, fontFamily: BASE_FONT }}
      >
        {props.label}
      </td>
      <td
        className="fu-text"
        style={{
          padding: "5px 0",
          textAlign: "right",
          fontSize: 13,
          color: COLORS.ink,
          fontFamily: BASE_FONT,
        }}
      >
        {props.value}
      </td>
    </tr>
  );
}

export function DataPanel(props: { children: ReactNode }) {
  return (
    <Section
      className="fu-panel"
      style={{
        backgroundColor: COLORS.pearl,
        borderRadius: 14,
        padding: "14px 18px",
        margin: "0 0 16px",
      }}
    >
      <table role="presentation" style={{ width: "100%", borderCollapse: "collapse" }}>
        {props.children}
      </table>
    </Section>
  );
}

/** Saludo inicial */
export function Greeting(props: { name?: string }) {
  return (
    <Paragraph>
      Hola{props.name ? <strong>{" "}{props.name}</strong> : null}:
    </Paragraph>
  );
}
