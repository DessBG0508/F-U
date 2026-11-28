/**
 * image-pipeline — variantes responsivas para las imágenes del CMS (F&U).
 *
 * Entrada: buffer de la imagen original (JPEG/PNG/WebP/GIF/AVIF, ya validado
 * por /api/admin/upload). Salida: el original intacto en public/uploads/ más
 * tres tallas — thumb (200 px), card (600 px) y hero (1200 px) — cada una en
 * AVIF (primario) y WebP (fallback).
 *
 * En producción las tres tallas se regeneran igual; el CDN (Cloudflare/Vercel)
 * sirve la más cercana al viewport (ver docs/SCALING.md).
 *
 * Robustez: un fallo de encode en una variante concreta NO rompe la subida;
 * esa entrada se omite del resultado (set parcial) y queda un console.warn.
 * El original SIEMPRE se guarda tal cual.
 */

import { mkdir, writeFile } from "fs/promises";
import path from "path";
import sharp from "sharp";

/** Anchos objetivo de cada talla en px. Reutilizable por otros módulos. */
export const IMAGE_WIDTHS = { thumb: 200, card: 600, hero: 1200 } as const;

export type ImageSizeKey = keyof typeof IMAGE_WIDTHS; // "thumb" | "card" | "hero"

/** Parámetros de calidad de los encoders derivados. */
const AVIF_QUALITY = 50;
const AVIF_EFFORT = 4;
const WEBP_QUALITY = 78;

/** Archivo de variante: URL pública + peso en bytes. */
export type ImageVariantFile = {
  url: string;
  bytes: number;
  /** Fallback WebP de la misma talla (para <picture>/<source>). Ausente si el primario ya es WebP o si el WebP falló. */
  webpUrl?: string;
  webpBytes?: number;
};

export type ImageVariantSet = {
  original: {
    url: string;
    width: number;
    height: number;
    bytes: number;
    format: string;
  };
  /** Opcionales por diseño: si ambos encodes (AVIF+WebP) de una talla fallan, la entrada se omite (set parcial). */
  thumb?: ImageVariantFile; // 200 px ancho
  card?: ImageVariantFile; // 600 px ancho
  hero?: ImageVariantFile; // 1200 px ancho
};

const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

/**
 * Procesa una imagen ya validada: guarda el original sin tocar y genera las
 * variantes thumb/card/hero en AVIF (quality 50, effort 4) y WebP
 * (quality 78). Devuelve el set completo aunque alguna variante falle.
 */
export async function processUploadedImage(
  buffer: Buffer,
  baseName: string,
  originalExt: string
): Promise<ImageVariantSet> {
  // Defensivo: el caller normalmente ya creó el directorio.
  await mkdir(UPLOADS_DIR, { recursive: true });

  // 1) El original SIEMPRE se conserva tal cual. Escritura idempotente: si el
  //    caller ya lo guardó, son exactamente los mismos bytes en la misma ruta.
  const originalName = `${baseName}.${originalExt}`;
  await writeFile(path.join(UPLOADS_DIR, originalName), buffer);

  // 2) Dimensiones del original vía metadatos de sharp (0 si es ilegible).
  let width = 0;
  let height = 0;
  let format = originalExt;
  try {
    const meta = await sharp(buffer).metadata();
    width = meta.width ?? 0;
    height = meta.height ?? 0;
    format = meta.format ?? originalExt;
  } catch (error) {
    console.warn(
      `[image-pipeline] metadatos ilegibles para ${baseName} (se reportan 0x0):`,
      error
    );
  }

  // 3) Variantes en paralelo. GIF animado: sharp toma el primer fotograma
  //    para AVIF/WebP (el original conserva la animación intacta).
  const [thumb, card, hero] = await Promise.all([
    writeSizeVariants(buffer, baseName, "thumb"),
    writeSizeVariants(buffer, baseName, "card"),
    writeSizeVariants(buffer, baseName, "hero"),
  ]);

  return {
    original: {
      url: `/uploads/${originalName}`,
      width,
      height,
      bytes: buffer.byteLength,
      format,
    },
    thumb,
    card,
    hero,
  };
}

/**
 * Genera las dos variantes (AVIF primario + WebP fallback) de una talla.
 * Nunca lanza: cada encode va en su propio try/catch y devuelve undefined
 * si ambos fallaron. `withoutEnlargement` evita upscale de fuentes más
 * chicas que la talla objetivo; rotate() respeta la orientación EXIF para
 * que la variante coincida con lo que el navegador muestra del original.
 */
async function writeSizeVariants(
  buffer: Buffer,
  baseName: string,
  size: ImageSizeKey
): Promise<ImageVariantFile | undefined> {
  const width = IMAGE_WIDTHS[size];
  const avifName = `${baseName}-${size}.avif`;
  const webpName = `${baseName}-${size}.webp`;

  let avif: { url: string; bytes: number } | null = null;
  let webp: { url: string; bytes: number } | null = null;

  try {
    const info = await sharp(buffer)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .avif({ quality: AVIF_QUALITY, effort: AVIF_EFFORT })
      .toFile(path.join(UPLOADS_DIR, avifName));
    avif = { url: `/uploads/${avifName}`, bytes: info.size ?? 0 };
  } catch (error) {
    console.warn(
      `[image-pipeline] AVIF ${size} falló para ${baseName} (se omite):`,
      error
    );
  }

  try {
    const info = await sharp(buffer)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toFile(path.join(UPLOADS_DIR, webpName));
    webp = { url: `/uploads/${webpName}`, bytes: info.size ?? 0 };
  } catch (error) {
    console.warn(
      `[image-pipeline] WebP ${size} falló para ${baseName} (se omite):`,
      error
    );
  }

  if (avif && webp) {
    return {
      url: avif.url,
      bytes: avif.bytes,
      webpUrl: webp.url,
      webpBytes: webp.bytes,
    };
  }
  if (avif) return avif; // solo sobrevivió el AVIF
  if (webp) return webp; // solo sobrevivió el WebP
  return undefined; // set parcial: talla omitida
}
