import { NextRequest, NextResponse } from "next/server";
import { listCollections } from "@/lib/catalog";
import { requirePermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

/* GET /api/admin/collections — colecciones para el bulk "asignar a colección". */

export async function GET(req: NextRequest) {
  const guard = await requirePermission("products", "read")(req);
  if (guard.response) return guard.response;
  try {
    const collections = await listCollections();
    return NextResponse.json({
      ok: true,
      collections: collections.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        bannerUrl: c.bannerUrl,
        productIds: c.products.map((cp) => cp.productId),
      })),
    });
  } catch (error) {
    console.error("GET /api/admin/collections error:", error);
    return NextResponse.json(
      { error: "No se pudieron cargar las colecciones" },
      { status: 500 }
    );
  }
}
