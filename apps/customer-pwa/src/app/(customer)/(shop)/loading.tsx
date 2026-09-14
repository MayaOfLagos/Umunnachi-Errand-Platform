import { CategoryTileSkeleton, GridSkeleton, Skeleton } from '@/components/ui/skeleton';

/** Home, in skeleton: the same shapes in the same order, so nothing jumps. */
export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-7xl">
      <div className="hidden px-8 pt-8 md:block">
        <Skeleton className="h-9 w-72" />
        <Skeleton className="mt-2 h-4 w-48" />
      </div>
      <div className="grid gap-7 px-5 pt-3 md:gap-8 md:px-8 md:pt-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-7 lg:col-span-2">
          {/* The errand card, measured: 114px at 360 and 100 from `md`, where
              its pitch stops wrapping. It was 92 at every width. */}
          <Skeleton className="rounded-xl2 h-[114px] md:h-[100px]" />
          <div className="grid grid-cols-4 gap-2.5">
            {Array.from({ length: 4 }, (_, i) => (
              <CategoryTileSkeleton key={i} />
            ))}
          </div>
          <div className="pb-1">
            <Skeleton className="h-4 w-24" />
            <div className="mt-2.5 flex gap-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-9 w-16 rounded-full" />
              ))}
            </div>
          </div>
          <div>
            <div className="mb-4 flex items-end justify-between">
              <div>
                <Skeleton className="h-6 w-28" />
                <Skeleton className="mt-1.5 h-3 w-40" />
              </div>
              <Skeleton className="h-4 w-14" />
            </div>
            <GridSkeleton count={6} className="lg:grid-cols-3 xl:grid-cols-4" />
          </div>
          <Skeleton className="h-[62px] rounded-2xl" />
        </div>
        <aside className="hidden space-y-5 md:block">
          <Skeleton className="rounded-xl2 h-32" />
          <Skeleton className="rounded-xl2 h-28" />
          <Skeleton className="rounded-xl2 h-28" />
        </aside>
      </div>
    </div>
  );
}
