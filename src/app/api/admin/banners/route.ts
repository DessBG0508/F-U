import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createBanner,
  deleteBanner,
  listBanners,
  updateBanner,
} from "@/lib/data";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/banners — banners programados (CMS).
 *
 *   GET    → settings:read    (todos, incluidos programados/expirados)
 *   POST   → settings:update  (crear)
 *   PUT    → settings:update  (editar por id)
 *   DELETE → settings:update  (eliminar por ?id=)
 *
 * La activación por ventana de fechas se evalúa al LEER (sin cron):
 * un banner de Black Friday se publica solo el día señalado.
 */

const bannerSchema = z.object({
  position: z.enum(["hero", "medium", "side"]).default("medium"),
  imageUrl: z.string().min(1, "La imagen es obligatoria").max(2000),
  linkUrl: z.string().max(2000).default(""),
  alt: z.string().max(300).default(""),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

const bannerUpdateSchema = bannerSchema.partial().extend({
  id: z.string().min(1),
});

function fecha(value?: string | null): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function GET(req: NextRequest) {
  const guard = await requirePermission("settings", "read")(req);
  if (guard.response) return guard.response;

  try {
    const banners = await listBanners();
    return NextResponse.json({ ok: true, banners });
  } catch (error) {
    console.error("GET /api/admin/banners error:", error);
    return NextResponse.json(
      { error: "No se pudieron cargar los banners" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const guard = await requirePermission("settings", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, bannerSchema);
    if (!parsed.ok) return parsed.response;

    const banner = await createBanner({
      ...parsed.data,
      startDate: fecha(parsed.data.startDate) ?? null,
      endDate: fecha(parsed.data.endDate) ?? null,
    });

    await audit({
      action: AUDIT_ACTIONS.adminBannerCreated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: banner.id,
      req,
      details: { position: banner.position, alt: banner.alt, isActive: banner.isActive },
    });

    return NextResponse.json({ ok: true, banner });
  } catch (error) {
    console.error("POST /api/admin/banners error:", error);
    return NextResponse.json(
      { error: "No se pudo crear el banner" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const guard = await requirePermission("settings", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, bannerUpdateSchema);
    if (!parsed.ok) return parsed.response;
    const { id, ...rest } = parsed.data;

    const patch: Record<string, unknown> = { ...rest };
    if ("startDate" in rest) patch.startDate = fecha(rest.startDate ?? null);
    if ("endDate" in rest) patch.endDate = fecha(rest.endDate ?? null);

    const banner = await updateBanner(id, patch);
    if (!banner) {
      return NextResponse.json(
        { error: "Banner no encontrado" },
        { status: 404 }
      );
    }

    await audit({
      action: AUDIT_ACTIONS.adminBannerUpdated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: id,
      req,
      details: { campos: Object.keys(rest), isActive: banner.isActive },
    });

    return NextResponse.json({ ok: true, banner });
  } catch (error) {
    console.error("PUT /api/admin/banners error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar el banner" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requirePermission("settings", "update")(req);
  if (guard.response) return guard.response;

  try {
    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (!id) {
      return NextResponse.json({ error: "Falta el id" }, { status: 400 });
    }

    const removed = await deleteBanner(id);
    if (!removed) {
      return NextResponse.json(
        { error: "Banner no encontrado" },
        { status: 404 }
      );
    }

    await audit({
      action: AUDIT_ACTIONS.adminBannerDeleted,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: id,
      req,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/banners error:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar el banner" },
      { status: 500 }
    );
  }
}
