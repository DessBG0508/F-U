import { NextResponse } from "next/server";
import { getCatalogProductBySlug } from "@/lib/catalog";

export const dynamic = "force-dynamic";

/* GET /api/catalog/[slug] — ficha completa: variantes con stock, galería,
   pirámide olfativa, reseñas y recomendaciones de la misma familia. */

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const detail = await getCatalogProductBySlug(slug);
    if (!detail) {
      return NextResponse.json(
        { error: "Producto no encontrado o desactivado" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, product: detail });
  } catch (error) {
    console.error("GET /api/catalog/[slug] error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el producto" },
      { status: 500 }
    );
  }
}
