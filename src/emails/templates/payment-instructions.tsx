/**
 * PLANTILLA: payment_instructions — datos de transferencia (transaccional).
 *
 * Importe + concepto EXACTO (referencia) en panel monoespaciado para que el
 * equipo identifique el pago. Filas bancarias vacías se omiten. El pedido
 * entra en preparación cuando se valida el comprobante.
 */

import { Section, Text } from "@react-email/components";
import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  Panel,
  DataRow,
  DataPanel,
  mxn,
} from "../layout";
import type { PaymentInstructionsVars } from "../props";

export function buildPaymentInstructions(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as PaymentInstructionsVars;
  const name = String(v?.name ?? "").trim();
  const reference = String(v?.reference ?? "").trim();
  const amount = Number(v?.amount ?? 0); // anticipo del 50%
  const expiresAt = String(v?.expiresAt ?? "").trim() || "72 horas";
  const bankName = String(v?.bankName ?? "").trim();
  const accountHolder = String(v?.accountHolder ?? "").trim();
  const accountNumber = String(v?.accountNumber ?? "").trim();
  const clabe = String(v?.clabe ?? "").trim();
  const swift = String(v?.swift ?? "").trim();
  const instructions = String(v?.instructions ?? "").trim();

  const element = (
    <FuEmailLayout
      preview={`Anticipo del 50%: transferencia de ${mxn(amount)} con concepto ${reference} para reservar tu encargo`}
      heading="Tu pedido entra en cola al confirmar el anticipo"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Ir a mi cuenta", url: `${base}/cuenta` }}
      footerNote="Recibes este correo porque registraste una reserva pendiente de anticipo en fuperfumes.com. Nunca te pediremos datos de tarjeta."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {`Para reservar tu encargo, realiza una transferencia del anticipo (${mxn(amount)} — 50% del total) usando `}
        <strong>{"exactamente"}</strong>
        {" el siguiente concepto — así identificamos tu pago al momento. El 50% restante se paga al momento de la entrega personal."}
      </Paragraph>

      {/* Concepto exacto — panel monoespaciado centrado */}
      <Section style={{ textAlign: "center", margin: "0 0 16px" }}>
        <Text
          style={{
            backgroundColor: COLORS.ink,
            color: COLORS.pearl,
            fontFamily: "Courier New, monospace",
            letterSpacing: 4,
            padding: "10px 22px",
            display: "inline-block",
            borderRadius: 12,
            fontSize: 14,
            margin: 0,
          }}
        >
          {reference}
        </Text>
      </Section>

      <DataPanel>
        {bankName ? <DataRow label="Banco" value={bankName} /> : null}
        {accountHolder ? <DataRow label="Titular" value={accountHolder} /> : null}
        {accountNumber ? <DataRow label="Cuenta" value={accountNumber} /> : null}
        {clabe ? <DataRow label="CLABE" value={clabe} /> : null}
        {swift ? <DataRow label="SWIFT/BIC" value={swift} /> : null}
        <DataRow label="Anticipo (50% del total)" value={mxn(amount)} />
        {reference ? <DataRow label="Concepto" value={reference} /> : null}
      </DataPanel>

      <Paragraph>
        {"Cuando tengas la transferencia, sube tu comprobante desde "}
        <a
          href={`${base}/cuenta`}
          style={{ color: COLORS.gold, textDecoration: "underline" }}
        >
          {"tu cuenta"}
        </a>
        {" antes de que pasen "}
        <strong>{expiresAt}</strong>
        {"; después lo validamos personalmente, tu pedido entra en preparación y coordinamos la entrega — donde liquidas el 50% restante."}
      </Paragraph>

      {instructions ? <Panel>{instructions}</Panel> : null}
    </FuEmailLayout>
  );

  return {
    subject: `Instrucciones de transferencia · ${reference} · F&U Perfumes`,
    element,
  };
}
