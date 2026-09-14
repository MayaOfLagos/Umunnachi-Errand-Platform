import { GridSkeleton, Skeleton } from '@/components/ui/skeleton';

/**
 * Search while the query runs. The field and both chip rows are part of the
 * page, not the fallback, so they are drawn here too — the box the customer is
 * typing in must not disappear underneath them between keystrokes.
 */
export default function SearchLoading() {
  return (
    <div className="safe-top mx-auto max-w-4xl px-5 pt-4 md:px-8 md:pt-8" aria-busy="true">
      <Skeleton className="mb-4 hidden h-9 w-40 md:block" />

      <Skeleton className="h-[52px] w-full rounded-2xl" />

      <div className="-mx-5 mt-4 flex gap-2 overflow-hidden px-5 pb-1 md:mx-0 md:px-0">
        {['w-14', 'w-16', 'w-24', 'w-24', 'w-20', 'w-24', 'w-24'].map((w, i) => (
          <Skeleton key={i} className={`h-9 shrink-0 rounded-full ${w}`} />
        ))}
      </div>

      <Skeleton className="mt-4 h-3 w-36" />
      <div className="-mx-5 mt-2 flex gap-2 overflow-hidden px-5 pb-1 md:mx-0 md:px-0">
        {['w-16', 'w-16', 'w-16', 'w-20'].map((w, i) => (
          <Skeleton key={i} className={`h-9 shrink-0 rounded-full ${w}`} />
        ))}
      </div>

      <Skeleton className="mt-6 h-4 w-32" />

      <GridSkeleton count={6} className="mt-4" />
    </div>
  );
}
