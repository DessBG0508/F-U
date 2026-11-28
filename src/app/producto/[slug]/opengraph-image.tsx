import { ImageResponse } from "next/og";
import { getProductBySlugTagged } from "@/lib/cached-queries";

/**
 * OG IMAGE DINÁMICA POR PRODUCTO — 1200×630 (spec de Facebook/Twitter).
 *
 * Convención de archivo de Next.js: al existir opengraph-image.tsx en este
 * segmento, cada /producto/[slug] sirve su propia imagen en
 * /producto/[slug]/opengraph-image y Next la inyecta automáticamente en
 * og:image + twitter:image de esa ficha (cero configuración).
 *
 * Diseño: pearl con gradiente dorado F&U, nombre serif grande, subtítulo,
 * "desde $" (MXN) y sellos F&U — legible en miniaturas de WhatsApp/X/IG.
 * Cache: se sirve con el revalidate del segmento (30 s) y el producto
 * viene de la consulta tagged (unstable_cache, 5 min).
 */

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Ficha de producto — F&U Perfumes";

export default async function OpengraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const p = await getProductBySlugTagged(slug).catch(() => null);

  const name = p?.name ?? "F&U Perfumes";
  const subtitle = p?.subtitle ?? "Aromas que enamoran. Detalles que cuentan.";
  const price = p ? Math.min(...p.variants.map((v) => v.price)) : null;
  const family = p?.family ?? "";

  const familyLabel: Record<string, string> = {
    CITRICO: "Cítrico",
    FLORAL: "Floral",
    ORIENTAL: "Oriental",
    AMADERADO: "Amaderado",
    ACUATICO: "Acuático",
    GOURMAND: "Gourmand",
    CUERO: "Cuero",
    MINERAL: "Mineral",
    KIT: "Colección",
  };

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 84px",
          background:
            "linear-gradient(135deg, #fbf6f2 0%, #f7efe6 55%, #f0e2d0 100%)",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Marco dorado */}
        <div
          style={{
            position: "absolute",
            inset: 28,
            border: "1px solid rgba(184,153,104,0.55)",
            borderRadius: 24,
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 64,
            left: 120,
            width: 220,
            height: 3,
            background: "linear-gradient(90deg, #d4af37, rgba(212,175,55,0))",
            display: "flex",
          }}
        />

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 999,
              background: "linear-gradient(135deg, #d4af37, #b89968)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#ffffff",
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: 1,
            }}
          >
            F
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 26,
              letterSpacing: 8,
              color: "#6b5b4a",
              fontWeight: 600,
              textTransform: "uppercase",
            }}
          >
            F&U Perfumes
          </div>
        </div>

        {/* Nombre */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              display: "flex",
              fontSize: 108,
              fontWeight: 700,
              color: "#231d17",
              letterSpacing: -2,
              lineHeight: 1.02,
            }}
          >
            {name}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 40,
              color: "#8b6f47",
              fontStyle: "italic",
            }}
          >
            {subtitle}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: 14 }}>
            {[
              familyLabel[family] ?? "Eau de Parfum",
              "Reserva por encargo",
              "MMXXVI",
            ].map((chip) => (
              <div
                key={chip}
                style={{
                  display: "flex",
                  padding: "10px 22px",
                  borderRadius: 999,
                  border: "1px solid rgba(184,153,104,0.7)",
                  color: "#6b5b4a",
                  fontSize: 22,
                  letterSpacing: 2,
                }}
              >
                {chip}
              </div>
            ))}
          </div>
          {price !== null && Number.isFinite(price) && (
            <div
              style={{
                display: "flex",
                fontSize: 44,
                fontWeight: 600,
                color: "#8b6f47",
              }}
            >
              desde ${price}
            </div>
          )}
        </div>
      </div>
    ),
    { ...size }
  );
}
