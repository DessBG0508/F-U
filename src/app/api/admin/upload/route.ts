import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { requirePermission } from "@/lib/rbac";
import { AUDIT_ACTIONS, audit } from "@/lib/audit";
import {
  processUploadedImage,
  type ImageVariantSet,
} from "@/lib/image-pipeline";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/upload — subida de imágenes del CMS (settings:update).
 *
 * Acepta multipart/form-data con campo "file". Permitidas: JPEG, PNG,
 * WebP, GIF, AVIF — máx. 4 MB. Se guardan en public/uploads/ con nombre
 * aleatorio (nunca se confía en el nombre original) y se devuelve la
 * ruta pública para site_settings / banners. Cada subida queda en la
 * bitácora (admin.image_uploaded).
 *
 * Además del original, se generan variantes responsivas thumb/card/hero
 * en AVIF+WebP (src/lib/image-pipeline.ts) y se devuelven en el campo
 * `variants`. La respuesta conserva { ok, url } para compatibilidad con
 * el panel actual.
 */

const MAX_BYTES = 4 * 1024 * 1024;

const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export async function POST(req: NextRequest) {
  const guard = await requirePermission("settings", "update")(req);
  if (guard.response) return guard.response;

  try {
    const form = await req.formData();
    const file = form.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Adjunta un archivo en el campo 'file'" },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "La imagen supera el límite de 4 MB" },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    /* AUDITORÍA B15 — la extensión se deriva del CONTENIDO (magic bytes), no
     * del MIME declarado por el cliente. Además el contenido debe calzar con
     * el tipo declarado, así un fichero renombrado no pasa. */
    const sniffed = sniffMime(buffer);
    if (!sniffed || sniffed !== file.type || !signatureMatches(buffer, sniffed)) {
      return NextResponse.json(
        { error: "El archivo no es una imagen válida" },
        { status: 415 }
      );
    }
    const ext = ALLOWED[sniffed];

    const dir = path.join(process.cwd(), "public", "uploads");
    await mkdir(dir, { recursive: true });
    const name = `${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
    await writeFile(path.join(dir, name), buffer);

    // Variantes responsivas (thumb/card/hero en AVIF+WebP). El original ya
    // está guardado; el pipeline nunca lanza por fallos de encode, pero lo
    // envolvemos por si falla el FS: la subida NO debe romperse por ello.
    const baseName = name.replace(/\.[^.]+$/, "");
    let variants: ImageVariantSet | undefined;
    try {
      variants = await processUploadedImage(buffer, baseName, ext);
    } catch (pipelineError) {
      console.error("POST /api/admin/upload pipeline error:", pipelineError);
    }

    await audit({
      action: AUDIT_ACTIONS.adminImageUploaded,
      userId: guard.user.id,
      userEmail: guard.user.email,
      role: guard.roles[0] ?? null,
      resource: `/uploads/${name}`,
      req,
      details: {
        tipo: file.type,
        bytes: file.size,
        nombre: file.name.slice(0, 120),
        // Resumen pequeño de variantes, sin URLs para no inflar la bitácora.
        variantes: (["thumb", "card", "hero"] as const).filter(
          (s) => variants?.[s] != null
        ),
      },
    });

    return NextResponse.json({
      ok: true,
      url: `/uploads/${name}`, // igual que antes — compatibilidad
      variants, // nuevo: set thumb/card/hero (avif+webp)
    });
  } catch (error) {
    console.error("POST /api/admin/upload error:", error);
    return NextResponse.json(
      { error: "No se pudo subir la imagen" },
      { status: 500 }
    );
  }
}

/** Detección de MIME por contenido (magic bytes) — no se confía en file.type. */
function sniffMime(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b.subarray(1, 4).toString("ascii") === "PNG") return "image/png";
  if (b.subarray(0, 3).toString("ascii") === "GIF") return "image/gif";
  if (
    b.subarray(0, 4).toString("ascii") === "RIFF" &&
    b.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (b.subarray(4, 8).toString("ascii") === "ftyp") return "image/avif";
  return null;
}

/** Verificación ligera de firma mágica (JFIF/EXIF, PNG, GIF, RIFF, AVIF). */
function signatureMatches(b: Buffer, mime: string): boolean {
  if (b.length < 12) return false;
  switch (mime) {
    case "image/jpeg":
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "image/png":
      return (
        b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      );
    case "image/gif":
      return b.subarray(0, 3).toString("ascii") === "GIF";
    case "image/webp":
      return (
        b.subarray(0, 4).toString("ascii") === "RIFF" &&
        b.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "image/avif":
      return b.subarray(4, 8).toString("ascii") === "ftyp";
    default:
      return false;
  }
}
