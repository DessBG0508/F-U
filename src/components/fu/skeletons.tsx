import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * SKELETONS — AUDITORÍA A1.
 * Cada skeleton refleja la jerarquía visual del contenido real (misma
 * forma aproximada: proporciones, líneas de texto, filas) para que la
 * navegación no tenga flash de contenido ni saltos de layout.
 */

/** Tarjeta de producto: imagen 3:4 + nombre + familia + precio. */
export function ProductCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <Skeleton className="aspect-[3/4] w-full rounded-[1.25rem]" />
      <Skeleton className="h-4 w-3/4 rounded-full" />
      <Skeleton className="h-3 w-1/2 rounded-full" />
      <Skeleton className="h-4 w-1/3 rounded-full" />
    </div>
  );
}

/** Grid del storefront: 2 col móvil / 3 tablet / 4 desktop. */
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <ProductCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Hero del home: kicker + título grande + subtítulo + CTA + imagen. */
export function HeroSkeleton() {
  return (
    <section className="flex min-h-[60vh] items-center px-6 py-16 md:px-10">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 lg:grid-cols-2">
        <div className="space-y-5">
          <Skeleton className="h-3 w-32 rounded-full" />
          <Skeleton className="h-12 w-4/5 rounded-2xl md:h-16" />
          <Skeleton className="h-12 w-3/5 rounded-2xl md:h-16" />
          <Skeleton className="h-4 w-2/3 rounded-full" />
          <div className="flex gap-3 pt-2">
            <Skeleton className="h-12 w-44 rounded-full" />
            <Skeleton className="h-12 w-36 rounded-full" />
          </div>
        </div>
        <Skeleton className="aspect-[4/5] w-full rounded-[2rem] max-lg:hidden" />
      </div>
    </section>
  );
}

/** Carrusel de destacados (fallback del dynamic() del home). */
export function FeaturedCarouselSkeleton() {
  return (
    <section className="px-6 py-14 md:px-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-end justify-between">
          <div className="space-y-2">
            <Skeleton className="h-3 w-24 rounded-full" />
            <Skeleton className="h-8 w-56 rounded-xl" />
          </div>
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </section>
  );
}

/** Banner + grid de una página de categoría. */
export function CategorySkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-6">
      <div className="space-y-3">
        <Skeleton className="h-3 w-24 rounded-full" />
        <Skeleton className="h-10 w-64 rounded-xl" />
        <Skeleton className="h-4 w-80 max-w-full rounded-full" />
      </div>
      <div className="mt-6 flex gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-24 rounded-full" />
        ))}
      </div>
      <div className="mt-10">
        <ProductGridSkeleton count={6} />
      </div>
    </div>
  );
}

/** Ficha de producto: galería + panel de compra + reseñas. */
export function ProductDetailSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-6">
      <Skeleton className="h-4 w-56 rounded-full" />
      <div className="mt-8 grid gap-10 lg:grid-cols-2">
        <div className="space-y-4">
          <Skeleton className="aspect-square w-full rounded-[2rem]" />
          <div className="flex gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-20 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="space-y-5">
          <Skeleton className="h-3 w-20 rounded-full" />
          <Skeleton className="h-10 w-3/4 rounded-xl" />
          <Skeleton className="h-4 w-full rounded-full" />
          <Skeleton className="h-4 w-5/6 rounded-full" />
          <Skeleton className="h-8 w-40 rounded-full" />
          <div className="flex gap-2 pt-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-20 rounded-full" />
            ))}
          </div>
          <Skeleton className="h-14 w-full rounded-full" />
        </div>
      </div>
    </div>
  );
}

/** Filas tipo tabla/lista admin (encargos, emails, usuarios…). */
export function AdminListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="flex flex-wrap items-center gap-4 rounded-2xl border border-ink/8 bg-white/85 p-4"
        >
          <Skeleton className="h-4 w-28 rounded-full" />
          <Skeleton className="h-4 w-40 rounded-full" />
          <Skeleton className="h-4 w-20 rounded-full" />
          <div className="ml-auto flex gap-2">
            <Skeleton className="h-9 w-24 rounded-full" />
            <Skeleton className="h-9 w-9 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
