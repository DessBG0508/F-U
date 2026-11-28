import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/rbac";
import { findEmailMessageById } from "@/lib/emails-store";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/emails/preview?id=… — HTML exacto que se envió
 * (snapshot en la cola). Para abrirlo en pestaña nueva con formato de
 * email: Content-Type text/html + sandbox del propio navegador.
 */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("subscribers", "read")(req);
  if (guard.response) return guard.response;

  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!id) {
    return NextResponse.json({ error: "Falta id" }, { status: 400 });
  }
  const msg = await findEmailMessageById(id);
  if (!msg) {
    return NextResponse.json({ error: "Email no encontrado" }, { status: 404 });
  }
  return new NextResponse(msg.html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
