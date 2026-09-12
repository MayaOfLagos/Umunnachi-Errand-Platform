import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shaped like the real page: heading, four filter pills, then order cards with
 * the same 56px tile, three text lines and a trailing chevron. A spinner tells
 * the customer to wait; this tells them what they are waiting for.
 */
export default function OrdersLoading() {
  return (
    <div
      className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8"
      aria-busy="true"
      aria-label="Loading your orders"
    >
      <div className="mb-6">
        <Skeleton className="h-8 w-44 md:h-9" />
        <Skeleton className="mt-2 h-4 w-36" />
      </div>

      <div className="-mx-5 mb-6 flex gap-2 px-5 md:mx-0 md:px-0">
        <Skeleton className="h-9 w-16 shrink-0 rounded-full" />
        <Skeleton className="h-9 w-20 shrink-0 rounded-full" />
        <Skeleton className="h-9 w-28 shrink-0 rounded-full" />
        <Skeleton className="h-9 w-24 shrink-0 rounded-full" />
      </div>

      <ul className="space-y-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="flex items-center gap-4 rounded-xl2 bg-white p-4 shadow-soft">
            <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-40 max-w-[70%]" />
              <Skeleton className="mt-1.5 h-3 w-32 max-w-[55%]" />
              <div className="mt-2.5 flex items-center gap-2">
                <Skeleton className="h-6 w-24 rounded-full" />
                <Skeleton className="h-3 w-14" />
              </div>
            </div>
            <Skeleton className="h-4 w-4 shrink-0" />
          </li>
        ))}
      </ul>
    </div>
  );
}
