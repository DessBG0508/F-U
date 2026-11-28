import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { z } from "zod";
import {
  emailStats,
  listEmailMessages,
  findEmailMessageById,
  patchEmailMessage,
} from "@/lib/emails-store";
import { sendWeeklyDigest } from "@/lib/mail-notify";
import { tickWorker } from "@/lib/mail-queue";

export const dynamic = "force-dynamic";

/**
 * /api/admin/emails — panel de infraestructura de email (RBAC):
 *   GET  → subscribers:read   — estadísticas + últimos mensajes
 *          ?status=&template=&to=&orderId=&limit=&offset=
 *   POST → subscribers:update — acciones:
 *          · resend        → vuelve a encolar un email (sent/failed)
 *          · cancel        → cancela un pendiente
 *          · send-digest   → newsletter_weekly a suscriptores vigentes
 *   Cada acción queda en audit_logs.
 */

/* AUDITORÍA B20/L4 — query params validados con zod (antes Number() crudo). */
const listQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).catch(50),
    offset: z.coerce.number().int().min(0).max(100_000).catch(0),
  })
  .passthrough();

export async function GET(req: NextRequest) {
  const guard = await requirePermission("subscribers", "read")(req);
  if (guard.response) return guard.response;

  try {
    const { searchParams } = new URL(req.url);
    const parsedQuery = listQuerySchema.parse(Object.fromEntries(searchParams));
    const [stats, messages] = await Promise.all([
      emailStats(),
      listEmailMessages({
        status: searchParams.get("status") ?? undefined,
        template: searchParams.get("template") ?? undefined,
        to: searchParams.get("to") ?? undefined,
        orderId: searchParams.get("orderId") ?? undefined,
        limit: parsedQuery.limit,
        offset: parsedQuery.offset,
      }),
    ]);

    return NextResponse.json({
      ok: true,
      stats,
      messages: messages.map((m) => ({
        ...m,
        html: undefined, // la vista previa va por /preview (payload ligero)
      })),
    });
  } catch (error) {
    console.error("GET /api/admin/emails error:", error);
    return NextResponse.json({ error: "No se pudo leer el histórico" }, { status: 500 });
  }
}

const actionSchema = z.object({
  action: z.enum(["resend", "cancel", "send-digest"]),
  id: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const guard = await requirePermission("subscribers", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, actionSchema);
    if (!parsed.ok) return parsed.response;

    if (parsed.data.action === "send-digest") {
      const queued = await sendWeeklyDigest();
      void tickWorker();
      await audit({
        action: "admin.email_digest_queued",
        userId: guard.user.id,
        userEmail: guard.user.email,
        role: guard.roles[0] ?? null,
        req,
        details: { destinatarios: queued },
      });
      return NextResponse.json({
        ok: true,
        queued,
        message: `Digest encolado para ${queued} suscriptores vigentes (la cola respeta el límite diario del proveedor).`,
      });
    }

    if (!parsed.data.id) {
      return NextResponse.json({ error: "Falta el id del email" }, { status: 400 });
    }
    const msg = await findEmailMessageById(parsed.data.id);
    if (!msg) {
      return NextResponse.json({ error: "Email no encontrado" }, { status: 404 });
    }

    if (parsed.data.action === "resend") {
      await patchEmailMessage(msg.id, {
        status: "pending",
        nextAttemptAt: new Date().toISOString(),
        error: null,
      });
      void tickWorker(); // envío inmediato fuera del tick
      await audit({
        action: "admin.email_resent",
        userId: guard.user.id,
        userEmail: guard.user.email,
        role: guard.roles[0] ?? null,
        resource: msg.id,
        req,
        details: { to: msg.to, template: msg.template },
      });
      return NextResponse.json({ ok: true, message: "Email reencolado" });
    }

    // cancel
    await patchEmailMessage(msg.id, { status: "cancelled" });
    await audit({
      action: "admin.email_cancelled",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: msg.id,
      req,
      details: { to: msg.to, template: msg.template },
    });
    return NextResponse.json({ ok: true, message: "Email cancelado" });
  } catch (error) {
    console.error("POST /api/admin/emails error:", error);
    return NextResponse.json({ error: "No se pudo procesar la acción" }, { status: 500 });
  }
}
