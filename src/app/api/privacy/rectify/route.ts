import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { rateLimit, rateLimitedResponse, clientIp } from "@/lib/rate-limit";
import {
  rectifyUserData,
  findUserByEmail,
  createPrivacyRequest,
  ensurePrivacySeed,
} from "@/lib/data";
import { invalidateRbacCache } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { notifyArcoRequest } from "@/lib/mail-notify";

export const dynamic = "force-dynamic";

/**
 * POST /api/privacy/rectify — DERECHO ARCO DE RECTIFICACIÓN (LFPDPPP
 * Art. 27/28): corrige nombre, teléfono o correo del titular.
 * El cambio de correo exige que el nuevo no esté registrado.
 */
const schema = z
  .object({
    name: z.string().min(2).max(80).optional(),
    phone: z.string().max(24).nullable().optional(),
    email: z.string().email().max(160).optional(),
  })
  .refine((d) => d.name !== undefined || d.phone !== undefined || d.email !== undefined, {
    message: "Nada que rectificar",
  });

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sin sesión activa" }, { status: 401 });
  }

  const rl = await rateLimit(`privacy:${clientIp(req)}`, 10, 60_000);
  if (!rl.ok) return rateLimitedResponse(rl.retryAfterSec);

  try {
    const parsed = await validateBody(req, schema);
    if (!parsed.ok) return parsed.response;
    const { name, phone, email } = parsed.data;

    await ensurePrivacySeed();

    if (email) {
      const normalized = email.trim().toLowerCase();
      if (normalized !== user.email) {
        const existing = await findUserByEmail(normalized);
        if (existing) {
          return NextResponse.json(
            { error: "Ese correo ya está registrado en otra cuenta" },
            { status: 409 }
          );
        }
      }
    }

    const updated = await rectifyUserData(user.id, { name, phone, email });
    invalidateRbacCache(user.id);

    const campos = [name !== undefined && "nombre", phone !== undefined && "telefono", email !== undefined && "correo"].filter(Boolean);

    await createPrivacyRequest({
      userId: user.id,
      userEmail: user.email,
      type: "RECTIFY",
      status: "RESOLVED",
      details: { canal: "self-service", campos },
    });
    await audit({
      action: "privacy.rectify",
      userId: user.id,
      userEmail: user.email,
      req,
      details: { campos },
    });

    /* Confirmación ARCO por correo vía cola (criterio: <60 s) */
    notifyArcoRequest(user.email, user.name, "RECTIFY");

    return NextResponse.json({
      ok: true,
      user: updated
        ? { id: updated.id, name: updated.name, email: updated.email, phone: updated.phone }
        : null,
    });
  } catch (error) {
    console.error("POST /api/privacy/rectify error:", error);
    return NextResponse.json(
      { error: "No se pudo rectificar tus datos" },
      { status: 500 }
    );
  }
}
