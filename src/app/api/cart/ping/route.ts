import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { upsertCartPing, convertCartPing } from "@/lib/emails-store";
import { rateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/cart/ping — snapshot del carrito para el email de
 * CARRITO ABANDONADO (1 h después, dedup 24 h, solo si conocemos el
 * email: sesión activa o carrito con email en el flujo de checkout).
 *
 * El cliente lo llama con debounce al cambiar el carrito (site-shell).
 * itemsCount 0 → marca el carrito como resuelto (no enviar).
 * Rate limit 30/min/IP. Sin PII si no hay sesión (items anónimos).
 */

const itemSchema = z.object({
  name: z.string().max(120),
  sizeLabel: z.string().max(40),
  qty: z.number().int().min(1).max(9),
  price: z.number().int().min(0).max(1_000_000),
});

const schema = z.object({
  items: z.array(itemSchema).max(12),
  total: z.number().int().min(0).max(10_000_000),
});

export async function POST(req: NextRequest) {
  const rl = await rateLimit(`cart-ping:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 });
    }

    const sessionId =
      req.headers.get("x-fu-anon-sid")?.slice(0, 64) || `ip-${clientIp(req)}`;

    if (parsed.data.items.length === 0) {
      await convertCartPing(sessionId);
      return NextResponse.json({ ok: true, abandoned: false });
    }

    // Email solo si hay sesión activa (nunca se pide en el ping)
    const user = await getSessionUser().catch(() => null);
    if (!user) {
      // Carrito anónimo: se registra sin email (el worker lo ignora)
      await upsertCartPing({
        sid: sessionId,
        email: null,
        userName: null,
        items: JSON.stringify(parsed.data.items),
        itemsCount: parsed.data.items.length,
        total: parsed.data.total,
      });
      return NextResponse.json({ ok: true, abandoned: false, emailKnown: false });
    }

    await upsertCartPing({
      sid: `user:${user.id}`,
      email: user.email,
      userName: user.name,
      items: JSON.stringify(parsed.data.items),
      itemsCount: parsed.data.items.length,
      total: parsed.data.total,
    });

    return NextResponse.json({ ok: true, abandoned: false, emailKnown: true });
  } catch (error) {
    console.error("POST /api/cart/ping error:", error);
    return NextResponse.json({ ok: false }, { status: 202 });
  }
}
