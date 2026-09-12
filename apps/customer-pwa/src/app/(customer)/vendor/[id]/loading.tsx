import { MenuItemRowSkeleton, Skeleton } from '@/components/ui/skeleton';

/**
 * A stall while its menu or shelf is being read. Hero, the three-panel info
 * strip and one section of items — the same shape, in the same places, so the
 * page settles rather than reflows.
 */
export default function VendorLoading() {
  return (
    <div className="pb-6" aria-busy="true">
      <section className="relative overflow-hidden bg-gradient-to-br from-cream-200 to-cream-100 pb-16 pt-4 md:pt-8">
        <div className="mx-auto flex max-w-4xl items-start justify-between gap-4 px-5 md:px-8">
          <Skeleton className="h-8 w-20 rounded-full bg-white/60" />
        </div>
        <div className="mx-auto mt-6 flex max-w-4xl items-center gap-5 px-5 md:px-8">
          <Skeleton className="h-24 w-24 shrink-0 rounded-3xl bg-white/70 md:h-28 md:w-28" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-7 w-52 bg-white/60" />
            <Skeleton className="h-4 w-40 bg-white/60" />
            <Skeleton className="h-3 w-56 bg-white/60" />
          </div>
        </div>
      </section>

      <div className="relative mx-auto -mt-10 max-w-4xl px-5 md:px-8">
        <div className="grid grid-cols-3 divide-x divide-ink/5 overflow-hidden rounded-xl2 bg-white shadow-float">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2 p-3 md:p-4">
              <Skeleton className="mx-auto h-2.5 w-16" />
              <Skeleton className="mx-auto h-4 w-14" />
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-5 pt-8 md:px-8">
        <div className="mb-2 flex flex-wrap gap-2">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-20 rounded-full" />
          <Skeleton className="h-6 w-28 rounded-full" />
        </div>

        <section className="mt-8">
          <div className="mb-3 flex items-baseline justify-between">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3 w-6" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <MenuItemRowSkeleton key={i} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
