import { NextResponse } from "next/server";
import { listProducts } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const products = await listProducts();
    return NextResponse.json({ products });
  } catch (error) {
    console.error("GET /api/products error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el catálogo" },
      { status: 500 }
    );
  }
}
