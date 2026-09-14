import { GridSkeleton, Skeleton } from '@/components/ui/skeleton';

/**
 * A stall while its menu or shelf is being read: the back pill, the logo tile
 * beside the name, the quiet fact line, the section chips and one grid of
 * items — the same shapes in the same places, so the page settles rather than
 * reflows.
 */
export default function VendorLoading() {
  return (
    <div className="mx-auto max-w-4xl px-5 pb-6 md:px-8" aria-busy="true">
      <div className="safe-top pt-3 md:pt-6">
        <Skeleton className="h-9 w-24 rounded-full" />

        <div className="mt-4 flex items-center gap-3.5">
          <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
          <Skeleton className="h-7 w-48" />
        </div>

        <Skeleton className="mt-3 h-3.5 w-56" />

        <div className="mt-3 flex items-center gap-2.5">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-3.5 w-40" />
        </div>

        <Skeleton className="mt-3 h-3.5 w-48" />
      </div>

      <div className="mt-5 flex gap-2 overflow-hidden py-2">
        {['w-24', 'w-20', 'w-24', 'w-20'].map((w, i) => (
          <Skeleton key={i} className={`h-9 shrink-0 rounded-full ${w}`} />
        ))}
      </div>

      <div className="pt-7">
        <div className="mb-3 flex items-baseline justify-between">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-3 w-5" />
        </div>
        <GridSkeleton count={6} kind="product" />
      </div>
    </div>
  );
}
