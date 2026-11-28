/**
 * PLANTILLA: order_received — confirmación de reserva recibida (transaccional).
 *
 * El encargo quedó registrado y en preparación; sin cargos en línea, el pago se
 * coordina al confirmar. Muestra referencia, artículos y total.
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  DataRow,
  DataPanel,
  mxn,
} from "../layout";
import type { OrderVars } from "../props";

export function buildOrderReceived(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as OrderVars;
  const name = String(v?.name ?? "").trim();
  const reference = String(v?.reference ?? "").trim();
  const eta = String(v?.eta ?? "").trim() || "~2 semanas";
  const orderUrl = v?.orderUrl ? String(v.orderUrl) : `${base}/pedidos`;
  const items = (
    Array.isArray(v?.items) ? v.items : []
  ) as unknown as Record<string, unknown>[];
  const total =
    v?.total != null && !Number.isNaN(Number(v.total)) ? Number(v.total) : undefined;

  const element = (
    <FuEmailLayout
      preview={`Reserva ${reference} recibida — asegura tu fragancia con el anticipo del 50%`}
      heading="Reserva recibida — asegura tu fragancia con el anticipo"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Ver mi pedido", url: orderUrl }}
      footerNote="No se realiza ningún cargo en línea: la reserva se confirma con un anticipo del 50% por transferencia y el resto se paga al entregar. Recibes este correo por tu reserva en fuperfumes.com."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"Confirmamos que recibimos tu reserva"}
        {total != null ? ` con un total de ${mxn(total)}` : ""}
        {". Tu encargo ya quedó registrado: para reservar tu fragancia transferimos contigo el anticipo del 50% (te llega por correo con el concepto exacto) y el tiempo estimado de preparación es de "}
        <strong>{eta}</strong>
        {"."}
      </Paragraph>

      <DataPanel>
        {reference ? <DataRow label="Referencia" value={reference} /> : null}
        {items.map((item, i) => {
          const iName = String(item?.name ?? "");
          const sizeLabel = String(item?.sizeLabel ?? "").trim();
          const qty = Number(item?.qty ?? 0) || 1;
          const price = Number(item?.price ?? 0);
          return (
            <DataRow
              key={`item-${i}`}
              label={`${qty}× ${iName}${sizeLabel ? ` · ${sizeLabel}` : ""}`}
              value={mxn(price * qty)}
            />
          );
        })}
        {total != null ? <DataRow label="Anticipo a transferir (50%)" value={mxn(Math.round(total * 50) / 100)} /> : null}
        {total != null ? <DataRow label="Restante al entregar (50%)" value={mxn(total - Math.round(total * 50) / 100)} /> : null}
        {total != null ? <DataRow label="Total" value={mxn(total)} /> : null}
      </DataPanel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        En cuanto confirmemos el anticipo te avisaremos por correo y tu fragancia
        entrará en preparación. ¿Dudas? Escríbenos a atencion@fuperfumes.com —
        nuestro equipo responde personalmente.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: `Reserva recibida · ${reference} · F&U Perfumes`,
    element,
  };
}
