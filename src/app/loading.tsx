import {
  FeaturedCarouselSkeleton,
  HeroSkeleton,
  ProductGridSkeleton,
} from "@/components/fu/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * AUDITORÍA A1 — skeleton de la home con la jerarquía real:
 * hero → carrusel destacados → categorías → grid.
 */
export default function Loading() {
  return (
    <div>
      <HeroSkeleton />
      <FeaturedCarouselSkeleton />
      <section className="px-6 py-14 md:px-10">
        <div className="mx-auto max-w-6xl">
          <Skeleton className="mb-6 h-8 w-52 rounded-xl" />
          <ProductGridSkeleton count={8} />
        </div>
      </section>
    </div>
  );
}
