import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { addReview, getCatalogProductBySlug } from "@/lib/catalog";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/* POST /api/catalog/[slug]/reviews — crear reseña (solo con sesión).
   El badge "compra verificada" se calcula servidor: el usuario tiene una
   orden pagada/entregada que incluye este producto. */

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).default(""),
  body: z.string().trim().min(10, "Cuéntanos algo más (10+ caracteres)").max(1500),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const rl = await rateLimit(`reviews:${clientIp(req)}`, 6, 60_000);
    if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Inicia sesión para escribir una reseña" },
        { status: 401 }
      );
    }

    const { slug } = await params;
    const product = await getCatalogProductBySlug(slug, true);
    if (!product) {
      return NextResponse.json(
        { error: "Producto no encontrado" },
        { status: 404 }
      );
    }

    const parsed = await validateBody(req, reviewSchema);
    if (!parsed.ok) return parsed.response;

    const review = await addReview({
      productId: product.id,
      userId: user.id,
      authorName: user.name,
      rating: parsed.data.rating,
      title: parsed.data.title,
      body: parsed.data.body,
    });

    await audit({
      action: "catalog.review_created",
      userId: user.id,
      userEmail: user.email,
      resource: product.slug,
      req,
      details: { rating: review.rating, verified: review.isVerified },
    });

    return NextResponse.json({ ok: true, review });
  } catch (error) {
    console.error("POST reviews error:", error);
    return NextResponse.json(
      { error: "No se pudo publicar la reseña" },
      { status: 500 }
    );
  }
}
