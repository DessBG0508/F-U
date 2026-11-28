import { NextRequest, NextResponse } from "next/server";
import { getCatalogProducts, listCollections } from "@/lib/catalog";

export const dynamic = "force-dynamic";

/* GET /api/catalog — catálogo activo (variantes, stock y precios desde
   las tablas normalizadas) para filtrado client-side del storefront. */

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const family = searchParams.get("familia")?.toUpperCase();
    const category = searchParams.get("categoria")?.toUpperCase();
    const format = searchParams.get("formato")?.toUpperCase();
    const inStock = searchParams.get("stock") === "1";

    let products = await getCatalogProducts();
    if (family && family !== "ALL") {
      products = products.filter((p) => p.family === family);
    }
    if (category && category !== "ALL") {
      products = products.filter((p) => p.category === category);
    }
    if (format && format !== "ALL") {
      products = products.filter((p) => p.type === format);
    }
    if (inStock) {
      products = products.filter((p) => p.sizes.some((s) => (s.stock ?? 0) > 0));
    }

    return NextResponse.json({
      ok: true,
      total: products.length,
      products,
      collections: (await listCollections()).map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        productIds: c.products.map((cp) => cp.productId),
      })),
    });
  } catch (error) {
    console.error("GET /api/catalog error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el catálogo" },
      { status: 500 }
    );
  }
}
