/**
 * PLANTILLA: order_delivered — entrega confirmada (transaccional).
 *
 * Agradece y pide reseña: si hay reviewUrl el CTA apunta a la ficha del
 * producto; si no, a la colección. Las reseñas llevan badge "compra
 * verificada".
 */

import {
  COLORS,
  FuEmailLayout,
  Greeting,
  Paragraph,
  DataRow,
  DataPanel,
} from "../layout";
import type { OrderDeliveredVars } from "../props";

export function buildOrderDelivered(
  vars: Record<string, unknown>,
  base: string,
  unsub?: string
): { subject: string; element: React.ReactElement } {
  const v = vars as unknown as OrderDeliveredVars;
  const name = String(v?.name ?? "").trim();
  const reference = String(v?.reference ?? "").trim();
  const reviewUrl = v?.reviewUrl ? String(v.reviewUrl) : undefined;

  const element = (
    <FuEmailLayout
      preview="Entrega confirmada — gracias por tu compra, cuéntanos cómo te fue"
      heading="Disfruta tu fragancia"
      baseUrl={base}
      unsubscribeUrl={unsub}
      cta={
        reviewUrl
          ? { label: "Dejar mi reseña", url: reviewUrl }
          : { label: "Ver la colección", url: `${base}/` }
      }
      footerNote="Recibes este correo por la confirmación de entrega de tu pedido en fuperfumes.com. Nunca compartimos tus datos."
    >
      <Greeting name={name || undefined} />

      <Paragraph>
        {"Entrega confirmada — ¡gracias por confiar en F&U Perfumes! Esperamos que tu nueva fragancia te acompañe muchos días, de esos que se quedan en la memoria."}
      </Paragraph>

      <Paragraph>
        {"Tu opinión ayuda muchísimo a un negocio pequeño como el nuestro: si tienes dos minutos, cuéntanos cómo te fue con tu fragancia. Las reseñas se publican con el badge «compra verificada», para que otras personas sepan que venimos de una entrega real en F&U."}
      </Paragraph>

      <DataPanel>
        {reference ? <DataRow label="Referencia" value={reference} /> : null}
        <DataRow label="Estado" value="Entregado" />
      </DataPanel>

      <Paragraph style={{ fontSize: 12.5, color: COLORS.muted }}>
        ¿Dudas sobre cómo aplicar o conservar tu fragancia? Escríbenos a
        atencion@fuperfumes.com — te contestamos personalmente.
      </Paragraph>
    </FuEmailLayout>
  );

  return {
    subject: `Entrega confirmada · ${reference} · F&U Perfumes`,
    element,
  };
}
