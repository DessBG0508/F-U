import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { addImage, deleteImage, updateImage } from "@/lib/catalog";
import { requirePermission } from "@/lib/rbac";
import { validateBody } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * /api/admin/catalog/images — galería por producto (front/back/lifestyle).
 * La subida llega como data URL WebP comprimida en el cliente (drag-drop),
 * con miniatura generada por el propio navegador (misma fuente escalada).
 * RBAC: products:update (POST/PATCH) · products:delete (DELETE).
 */

const MAX_IMAGE_CHARS = 4_400_000; // ~3.1 MB binario tras compresión WebP

const mimeOk = (url: string) =>
  /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(url);

/* AUDITORÍA B15 — el MIME declarado debe coincidir con los magic bytes reales
 * (un .exe renombrado a data:image/png no pasa). Riesgo residual bajo: se
 * renderiza como <img src> y CSP solo permite img-src data:, pero se valida
 * igual que en /api/payments/upload. */
function imageMagicMime(dataUrl: string): string | null {
  const idx = dataUrl.indexOf(";base64,");
  if (idx < 0) return null;
  let buf: Buffer;
  try {
    buf = Buffer.from(dataUrl.slice(idx + 8), "base64");
  } catch {
    return null;
  }
  if (buf.length < 12) return null;
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString("ascii") === "PNG") {
    return "image/png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  return null;
}

const addSchema = z.object({
  productId: z.string().min(4).max(64),
  url: z
    .string()
    .refine(mimeOk, "Formato de imagen no válido (WebP/JPG/PNG)")
    .refine((v) => v.length <= MAX_IMAGE_CHARS, "La imagen supera el límite")
    .refine((v) => {
      const declared = v.slice(5, v.indexOf(";"));
      return imageMagicMime(v) === declared;
    }, "El contenido no coincide con el tipo declarado"),
  alt: z.string().trim().max(160).default(""),
  makePrimary: z.boolean().default(false),
});

const patchSchema = z.object({
  id: z.string().min(4).max(64),
  alt: z.string().trim().max(160).optional(),
  sortOrder: z.number().int().min(0).max(99).optional(),
  isPrimary: z.boolean().optional(),
});

const deleteSchema = z.object({ id: z.string().min(4).max(64) });

export async function POST(req: NextRequest) {
  const guard = await requirePermission("products", "update")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, addSchema);
    if (!parsed.ok) return parsed.response;
    const image = await addImage(parsed.data);
    await audit({
      action: "admin.catalog_image_added",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: parsed.data.productId,
      req,
      details: { primaria: image.isPrimary, bytes: image.url.length },
    });
    return NextResponse.json({ ok: true, image });
  } catch (error) {
    console.error("POST /api/admin/catalog/images error:", error);
    return NextResponse.json(
      { error: "No se pudo añadir la imagen" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requirePermission("products", "update")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, patchSchema);
    if (!parsed.ok) return parsed.response;
    const { id, ...patch } = parsed.data;
    const image = await updateImage(id, patch);
    await audit({
      action: "admin.catalog_image_updated",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: id,
      req,
      details: { cambios: Object.keys(patch) },
    });
    return NextResponse.json({ ok: true, image });
  } catch (error) {
    console.error("PATCH /api/admin/catalog/images error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar la imagen" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requirePermission("products", "delete")(req);
  if (guard.response) return guard.response;
  try {
    const parsed = await validateBody(req, deleteSchema);
    if (!parsed.ok) return parsed.response;
    const deleted = await deleteImage(parsed.data.id);
    if (!deleted) {
      return NextResponse.json(
        { error: "No encontramos esa imagen" },
        { status: 404 }
      );
    }
    await audit({
      action: "admin.catalog_image_deleted",
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: parsed.data.id,
      req,
      details: null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/catalog/images error:", error);
    return NextResponse.json(
      { error: "No se pudo eliminar la imagen" },
      { status: 500 }
    );
  }
}
