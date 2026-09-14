import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shaped like the tracking page: the sticky back bar, the rail card, the map
 * card, the rider row, a seven-step timeline and the receipt. The bones are in
 * the right places before the data lands, so nothing jumps when it does — the
 * rail is drawn in `cream-200` rather than orange because at this point we do
 * not know yet whether anything is live.
 */
export default function OrderLoading() {
  return (
    <div className="pb-4" aria-busy="true" aria-label="Loading your order">
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-2.5 md:px-8 md:py-4">
        <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
        <Skeleton className="h-4 w-44 max-w-[55%]" />
      </div>

      <div className="mx-auto max-w-3xl space-y-4 px-5 pt-1 md:px-8 md:pt-2">
        {/* the rail card */}
        <div className="rounded-xl2 border-ink/5 relative overflow-hidden border bg-white py-4 pl-5 pr-4">
          <span aria-hidden="true" className="bg-cream-200 absolute inset-y-0 left-0 w-1" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="mt-2 h-6 w-56 max-w-[80%]" />
          <Skeleton className="mt-2 h-3 w-44 max-w-[65%]" />
          <Skeleton className="mt-4 h-3 w-20" />
          <Skeleton className="mt-1.5 h-8 w-32" />
          <Skeleton className="mt-4 h-1 w-full rounded-full" />
        </div>

        {/* the map */}
        <Skeleton className="h-44 w-full rounded-2xl md:h-56" />

        {/* the rider */}
        <div className="rounded-xl2 border-ink/5 border bg-white p-4 md:p-5">
          <div className="flex items-center gap-3.5">
            <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-4 w-36 max-w-[70%]" />
              <Skeleton className="mt-2 h-3 w-44 max-w-[85%]" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
        </div>

        {/* the timeline */}
        <div className="rounded-xl2 border-ink/5 border bg-white p-5">
          <Skeleton className="h-5 w-24" />
          <div className="mt-4">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className="grid h-6 w-6 shrink-0 place-items-center">
                    <Skeleton className="h-2.5 w-2.5 rounded-full" />
                  </span>
                  {i < 6 && <Skeleton className="mt-1 w-0.5 flex-1 rounded-none" />}
                </div>
                <div className={i < 6 ? 'min-w-0 flex-1 pb-5' : 'min-w-0 flex-1'}>
                  <Skeleton className="h-4 w-32 max-w-[55%]" />
                  <Skeleton className="mt-1.5 h-3 w-48 max-w-[80%]" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* where it went */}
        <div className="rounded-xl2 border-ink/5 flex items-start gap-3 border bg-white p-5">
          <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-2 h-4 w-28" />
            <Skeleton className="mt-1.5 h-3 w-52 max-w-[85%]" />
          </div>
        </div>

        {/* the receipt */}
        <div className="rounded-xl2 border-ink/5 border bg-white p-5">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-3 w-28" />
          </div>
          <Skeleton className="h-11 w-full rounded-xl" />
          <div className="mt-4 space-y-2.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex justify-between">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3.5 w-14" />
              </div>
            ))}
          </div>
          <div className="border-ink/5 mt-3 flex items-baseline justify-between border-t pt-2.5">
            <Skeleton className="h-4 w-14" />
            <Skeleton className="h-5 w-24" />
          </div>
        </div>
      </div>
    </div>
  );
}
