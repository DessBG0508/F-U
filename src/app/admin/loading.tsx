import { AdminListSkeleton } from "@/components/fu/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/** AUDITORÍA A1 — skeleton del panel admin (tabs + listas). */
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-[104px] pb-16 md:px-6">
      <Skeleton className="h-8 w-64 rounded-xl" />
      <div className="mt-6 flex gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-28 rounded-full" />
        ))}
      </div>
      <div className="mt-8">
        <AdminListSkeleton rows={6} />
      </div>
    </div>
  );
}
