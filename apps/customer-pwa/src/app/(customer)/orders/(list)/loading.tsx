import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shaped like the real page: title, four filter chips, one rail card for the
 * order in flight and then the quiet panel of past ones, divided the same way
 * and at the same row height. A spinner tells the customer to wait; this tells
 * them what they are waiting for, and nothing jumps when it lands.
 */
export default function OrdersLoading() {
  return (
    <div
      className="mx-auto max-w-3xl px-5 pt-3 md:px-8 md:pt-8"
      aria-busy="true"
      aria-label="Loading your orders"
    >
      <Skeleton className="h-8 w-44 md:h-10" />
      <Skeleton className="mt-2 h-4 w-40" />

      <div className="-mx-5 mt-4 flex gap-2 px-5 md:mx-0 md:px-0">
        <Skeleton className="h-10 w-16 shrink-0 rounded-full" />
        <Skeleton className="h-10 w-24 shrink-0 rounded-full" />
        <Skeleton className="h-10 w-32 shrink-0 rounded-full" />
        <Skeleton className="h-10 w-28 shrink-0 rounded-full" />
      </div>

      {/* The order in flight */}
      <div className="border-ink/5 relative mt-6 overflow-hidden rounded-2xl border bg-white py-3.5 pl-[18px] pr-4">
        <span aria-hidden="true" className="bg-cream-200 absolute inset-y-0 left-0 w-1" />
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-8 w-16 shrink-0 rounded-full" />
        </div>
        <Skeleton className="mt-2 h-4 w-56 max-w-[80%]" />
        <Skeleton className="mt-2 h-3 w-40 max-w-[60%]" />
        <Skeleton className="mt-3 h-1 w-full rounded-full" />
      </div>

      {/* Everything that already happened */}
      <div className="divide-ink/5 border-ink/5 mt-7 divide-y overflow-hidden rounded-2xl border bg-white">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-3 px-3.5 py-3">
            <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <Skeleton className="h-4 w-40 max-w-[60%]" />
                <Skeleton className="h-3.5 w-14 shrink-0" />
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Skeleton className="h-4 w-20 rounded-full" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
            <Skeleton className="h-4 w-4 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
