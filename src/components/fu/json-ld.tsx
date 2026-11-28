/**
 * JSON-LD SERVER COMPONENT — schema.org structured data.
 *
 * Uso: <JsonLd data={productJsonLd(detail)} /> dentro de cualquier server
 * component. Renderiza <script type="application/ld+json"> que Google
 * parsea para Rich Results (Producto, Breadcrumbs, Organization, FAQ…).
 *
 * Seguridad: JSON.stringify con escape de "<" evita inyección de
 * </script> desde contenido editable del panel admin.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | null }) {
  if (!data) return null;
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}
