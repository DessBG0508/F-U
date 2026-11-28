/**
 * PLANTILLA: abandoned_cart — recordatorio de selección sin completar
 * (MARKETING).
 *
 * Tono empático y breve: guardamos tu selección, urgencia suave (reserva
 * por encargo = cupos limitados). Pasa `unsub` al layout — el pie renderiza
 * la baja automáticamente.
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
import type { AbandonedCartVars } from "../props";

export function buildAbandonedCart(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as AbandonedCartVars;
  const name = String(v?.name ?? "").trim();
  const cartUrl = String(v?.cartUrl ?? "").trim() || `${base}/`;
  const items = (
    Array.isArray(v?.items) ? v.items : []
  ) as unknown as Record<string, unknown>[];
  const total = Number(v?.total ?? 0);

  const element = (
    <FuEmailLayout
      preview="Tu selección sigue guardada en F&U — completa tu reserva cuando quieras"
      heading="Tu selección sigue guardada"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={{ label: "Completar mi reserva", url: cartUrl }}
      footerNote="Recibes este correo porque dejaste una selección sin completar en fuperfumes.com. Es un recordatorio único de tu carrito."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"Guardamos la selección que dejaste a medio camino — sigue intacta, esperándote. Como reservamos por encargo, los cupos de cada lote son limitados: si te decides, aseguramos tu fragancia original para ti."}
      </Paragraph>

      {items.length > 0 ? (
        <DataPanel>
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
          <DataRow label="Total" value={mxn(total)} />
        </DataPanel>
      ) : null}

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        Sin prisas ni cargos: completar tu reserva no genera ningún cobro en
        línea — el pago se coordina al confirmar el encargo.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: "Tu selección te espera · F&U Perfumes",
    element,
  };
}
