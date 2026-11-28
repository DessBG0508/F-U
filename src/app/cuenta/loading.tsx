import { Skeleton } from "@/components/ui/skeleton";

/** AUDITORÍA A1 — skeleton de /cuenta (perfil + pedidos). */
export default function Loading() {
  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-12 md:grid-cols-[1fr_1.4fr] md:px-6">
      <div className="space-y-4 rounded-[2rem] border border-ink/8 bg-white/85 p-6">
        <Skeleton className="h-6 w-40 rounded-full" />
        <Skeleton className="h-4 w-56 rounded-full" />
        <Skeleton className="h-4 w-48 rounded-full" />
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
      <div className="space-y-4 rounded-[2rem] border border-ink/8 bg-white/85 p-6">
        <Skeleton className="h-4 w-24 rounded-full" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
    </div>
  );
}
