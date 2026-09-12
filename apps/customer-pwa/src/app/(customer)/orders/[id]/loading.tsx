import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shaped like the tracking page: the map band, the status card that overlaps
 * it, the rider row, a seven-step timeline and the money card. The bones are in
 * the right places before the data lands, so nothing jumps when it does.
 */
export default function OrderLoading() {
  return (
    <div className="pb-16" aria-busy="true" aria-label="Loading your order">
      <div className="relative h-64 bg-gradient-to-br from-emerald-50 to-cream-100 md:h-80">
        <div className="absolute left-5 top-4 md:left-8 md:top-6">
          <Skeleton className="h-11 w-11 rounded-full bg-white/70" />
        </div>
      </div>

      <div className="relative mx-auto -mt-8 max-w-3xl space-y-4 px-5 md:px-8">
        {/* the one loud thing */}
        <div className="rounded-xl2 bg-white p-4 shadow-float">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-2 h-8 w-32" />
        </div>

        {/* the rider */}
        <div className="rounded-xl2 bg-white p-4 shadow-soft md:p-5">
          <div className="flex items-center gap-4">
            <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-1.5 h-4 w-36 max-w-[70%]" />
              <Skeleton className="mt-1.5 h-3 w-44 max-w-[85%]" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
        </div>

        {/* the timeline */}
        <div className="rounded-xl2 bg-white p-5 shadow-soft">
          <Skeleton className="mb-4 h-4 w-20" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex gap-3 pb-4 last:pb-0">
              <div className="flex flex-col items-center">
                <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
                {i < 6 && <Skeleton className="mt-1 min-h-[28px] w-0.5 flex-1" />}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <Skeleton className="h-4 w-32 max-w-[55%]" />
                <Skeleton className="mt-1.5 h-3 w-48 max-w-[80%]" />
              </div>
            </div>
          ))}
        </div>

        {/* the money */}
        <div className="rounded-xl2 bg-white p-5 shadow-soft">
          <Skeleton className="mb-4 h-4 w-28" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-2.5 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <Skeleton className="h-4 w-40 max-w-[70%]" />
                <Skeleton className="mt-1 h-3 w-20" />
              </div>
              <Skeleton className="h-4 w-14 shrink-0" />
            </div>
          ))}
          <div className="my-3 h-px bg-ink/5" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-1.5 flex justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
          <div className="mt-2 flex justify-between border-t border-ink/5 pt-2.5">
            <Skeleton className="h-5 w-14" />
            <Skeleton className="h-5 w-20" />
          </div>
        </div>
      </div>
    </div>
  );
}
