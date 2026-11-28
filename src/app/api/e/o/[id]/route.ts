import { NextRequest, NextResponse } from "next/server";
import { bumpEmailMetric, findEmailMessageById, recordEmailEvent } from "@/lib/emails-store";
import { clientIp, clientUserAgent } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/e/o/[id].gif — PIXEL de apertura (tracking de emails).
 * Devuelve un GIF 1×1 transparente y registra el evento `open`.
 * Los bytes del pixel nunca se cachean (contadores precisos).
 */

const GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const messageId = id.replace(/\.gif$/, "");
  try {
    // Solo registra si el mensaje existe (evita ruido/abuso del endpoint)
    const row = await findEmailMessageById(messageId);
    if (row) {
      await bumpEmailMetric(messageId, "opens");
      await recordEmailEvent(
        messageId,
        "open",
        null,
        clientUserAgent(req),
        clientIp(req)
      );
    }
  } catch (error) {
    console.error("[e/o] tracking error:", error);
  }

  return new NextResponse(new Uint8Array(GIF), {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      "Content-Length": String(GIF.length),
    },
  });
}
