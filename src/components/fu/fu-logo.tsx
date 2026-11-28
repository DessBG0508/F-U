import { cn } from "@/lib/utils";

/**
 * Emblema F&U (frasco + filigranas) como máscara CSS.
 *
 * El PNG `/brand/fu-logo-mask.png` contiene la silueta del logo en el
 * canal alfa, así que el color lo pone el **fondo** del elemento:
 *
 * - Sin clases de fondo → `bg-current`: hereda `currentColor` (se tiñe
 *   con cualquier clase de texto, p.ej. `text-gold-deep`).
 * - Con clase de degradado (`bg-gold-gradient`, `bg-silver-gradient`,
 *   `bg-ocean-gradient`, `bg-blush-gradient`) → el logo toma la paleta
 *   de esa categoría automáticamente.
 *
 * Un solo asset sirve para todas las categorías y colores: cero peticiones
 * extra y cambio de color sin regenerar imágenes.
 */
const MASK_IMAGE = "url('/brand/fu-logo-mask.png')";
const WORDMARK_MASK_IMAGE = "url('/brand/fu-wordmark-mask.png')";

/** Proporción real del PNG recortado (1455×1309) — evita letterbox del mask. */
export const FU_LOGO_ASPECT = "1455 / 1309";
/** Proporción del monograma oficial U&F (1419×1293). */
export const FU_WORDMARK_ASPECT = "1419 / 1293";

function maskStyle(mask: string): React.CSSProperties {
  return {
    WebkitMaskImage: mask,
    maskImage: mask,
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
    WebkitMaskSize: "contain",
    maskSize: "contain",
    WebkitMaskPosition: "center",
    maskPosition: "center",
  };
}

export function FuLogo({
  className,
  style,
  title,
}: {
  /** Tamaño + fondo: `bg-current` por defecto, o un degradado de categoría. */
  className?: string;
  style?: React.CSSProperties;
  /** Si se pasa, el span es accesible (role="img"); si no, decorativo. */
  title?: string;
}) {
  return (
    <span
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("inline-block bg-current", className)}
      style={{ ...maskStyle(MASK_IMAGE), ...style }}
    />
  );
}

/**
 * Monograma oficial de las letras F&U (serif U&F entrelazadas, subido por
 * el cliente). Misma técnica de máscara: el color lo pone el fondo — así
 * navbar puede teñirlo por sección (plata en Hombre, oceánico en Unisex…)
 * con la misma clase de degradado que el emblema.
 */
export function FuWordmark({
  className,
  style,
  title,
}: {
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}) {
  return (
    <span
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("inline-block bg-current", className)}
      style={{ ...maskStyle(WORDMARK_MASK_IMAGE), ...style }}
    />
  );
}
