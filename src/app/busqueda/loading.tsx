import { ProductGridSkeleton } from "@/components/fu/skeletons";

/** AUDITORÍA A1 — skeleton de resultados de búsqueda. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-6">
      <div className="space-y-3">
        <div className="h-4 w-24 animate-pulse rounded-full bg-accent" />
        <div className="h-10 w-72 max-w-full animate-pulse rounded-xl bg-accent" />
      </div>
      <div className="mt-10">
        <ProductGridSkeleton count={6} />
      </div>
    </div>
  );
}
