import { Skeleton, VendorCardSkeleton } from '@/components/ui/skeleton';

/**
 * Search while the query runs. The field and the filter chips are part of the
 * page, not the fallback, so they are drawn here too — the box the customer is
 * typing in must not disappear underneath them between keystrokes.
 */
export default function SearchLoading() {
  return (
    <div className="mx-auto max-w-4xl px-5 pt-4 md:px-8 md:pt-8" aria-busy="true">
      <Skeleton className="mb-4 hidden h-9 w-40 md:block" />

      <Skeleton className="h-12 w-full rounded-xl" />

      <div className="-mx-5 mt-4 flex gap-2 overflow-hidden px-5 pb-1 md:mx-0 md:px-0">
        {['w-14', 'w-16', 'w-24', 'w-24', 'w-20', 'w-24', 'w-24'].map((w, i) => (
          <Skeleton key={i} className={`h-9 shrink-0 rounded-full ${w}`} />
        ))}
      </div>

      <Skeleton className="mt-6 h-4 w-32" />

      <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <VendorCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
