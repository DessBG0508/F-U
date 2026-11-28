import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSettings, saveSettings } from "@/lib/data";
import { settingsToRaw, type SiteSettings } from "@/lib/settings";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/settings — configuración editable del sitio (CMS).
 *
 *   GET → settings:read    (vista tipada completa)
 *   PUT → settings:update  (patch por secciones; guarda SOLO claves cambiadas)
 *
 * Auditoría: cada cambio queda en audit_logs con el detalle
 * clave → { de, a } (valores truncados) y quién lo hizo.
 */

const settingsSchema = z.record(z.string(), z.unknown());

const MAX_SETTINGS_BYTES = 400_000;

const SECTIONS_ALLOWED = new Set([
  "general",
  "hero",
  "marquee",
  "featured",
  "collections",
  "homepage",
  "footer",
  "social",
  "contact",
  "payments",
  "sizeImages",
  "newsletter",
  "seo",
  "legal",
]);

function trunc(v: unknown, max = 300): string {
  const s = typeof v === "string" ? v : JSON.stringify(v ?? null);
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function diffRaw(before: SiteSettings, after: SiteSettings) {
  const a = settingsToRaw(before);
  const b = settingsToRaw(after);
  const cambios: { key: string; de: string; a: string }[] = [];
  for (const key of Object.keys(b)) {
    if (JSON.stringify(b[key]) !== JSON.stringify(a[key])) {
      cambios.push({ key, de: trunc(a[key]), a: trunc(b[key]) });
    }
  }
  return cambios;
}

export async function PUT(req: NextRequest) {
  const guard = await requirePermission("settings", "update")(req);
  if (guard.response) return guard.response;

  try {
    const parsed = await validateBody(req, settingsSchema);
    if (!parsed.ok) return parsed.response;

    const patch = parsed.data;
    const unknownSections = Object.keys(patch).filter(
      (k) => !SECTIONS_ALLOWED.has(k)
    );
    if (unknownSections.length > 0) {
      return NextResponse.json(
        { error: `Secciones desconocidas: ${unknownSections.join(", ")}` },
        { status: 400 }
      );
    }

    const size = JSON.stringify(patch).length;
    if (size > MAX_SETTINGS_BYTES) {
      return NextResponse.json(
        { error: "La configuración es demasiado grande" },
        { status: 413 }
      );
    }

    const before = await getSettings();
    const settings = await saveSettings(patch, guard.user.email);
    const cambios = diffRaw(before, settings);

    await audit({
      action: AUDIT_ACTIONS.adminSettingsUpdated,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      req,
      details:
        cambios.length > 0
          ? { secciones: Object.keys(patch), cambios }
          : { secciones: Object.keys(patch), cambios: [], nota: "sin cambios" },
    });

    return NextResponse.json({ ok: true, settings, cambios });
  } catch (error) {
    console.error("PUT /api/admin/settings error:", error);
    return NextResponse.json(
      { error: "No se pudo guardar la configuración" },
      { status: 500 }
    );
  }
}

/* GET /api/admin/settings — lectura del panel */
export async function GET(req: NextRequest) {
  const guard = await requirePermission("settings", "read")(req);
  if (guard.response) return guard.response;

  try {
    const settings = await getSettings();
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error("GET /api/admin/settings error:", error);
    return NextResponse.json(
      { error: "No se pudo cargar la configuración" },
      { status: 500 }
    );
  }
}
