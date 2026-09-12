import type { CSSProperties } from 'react';

/**
 * Shaped like the tracking page: the map band, the status card that overlaps
 * it, the rider row, a seven-step timeline and the money card. The bones are in
 * the right places before the data lands, so nothing jumps when it does.
 */
function Shimmer({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <div
      className={`bg-cream-200 relative overflow-hidden rounded ${className ?? ''}`}
      style={style}
    >
      <div className="animate-shimmer absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/70 to-transparent" />
    </div>
  );
}

export default function OrderLoading() {
  return (
    <div className="pb-16" aria-busy="true" aria-label="Loading your order">
      <div className="to-cream-100 relative h-64 bg-gradient-to-br from-emerald-50 md:h-80">
        <div className="absolute left-5 top-4 md:left-8 md:top-6">
          <Shimmer className="h-11 w-11 rounded-full" />
        </div>
      </div>

      <div className="relative mx-auto -mt-8 max-w-3xl space-y-4 px-5 md:px-8">
        {/* status */}
        <div className="rounded-xl2 shadow-float bg-white p-4">
          <Shimmer className="h-3 w-24" />
          <Shimmer className="mt-2 h-8 w-32" />
        </div>

        {/* rider */}
        <div className="rounded-xl2 shadow-soft bg-white p-4 md:p-5">
          <div className="flex items-center gap-4">
            <Shimmer className="h-14 w-14 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <Shimmer className="h-3 w-20" />
              <Shimmer className="mt-1.5 h-4 w-36 max-w-[70%]" />
              <Shimmer className="mt-1.5 h-3 w-44 max-w-[85%]" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Shimmer className="h-12 rounded-xl" />
            <Shimmer className="h-12 rounded-xl" />
          </div>
        </div>

        {/* timeline */}
        <div className="rounded-xl2 shadow-soft bg-white p-5">
          <Shimmer className="mb-4 h-4 w-20" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex gap-3 pb-4 last:pb-0">
              <div className="flex flex-col items-center">
                <Shimmer className="h-7 w-7 shrink-0 rounded-full" />
                {i < 6 && <Shimmer className="mt-1 w-0.5 flex-1" style={{ minHeight: 28 }} />}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <Shimmer className="h-4 w-32 max-w-[55%]" />
                <Shimmer className="mt-1.5 h-3 w-48 max-w-[80%]" />
              </div>
            </div>
          ))}
        </div>

        {/* money */}
        <div className="rounded-xl2 shadow-soft bg-white p-5">
          <Shimmer className="mb-4 h-4 w-28" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-2.5 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <Shimmer className="h-4 w-40 max-w-[70%]" />
                <Shimmer className="mt-1 h-3 w-20" />
              </div>
              <Shimmer className="h-4 w-14 shrink-0" />
            </div>
          ))}
          <div className="bg-ink/5 my-3 h-px" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="mb-1.5 flex justify-between">
              <Shimmer className="h-4 w-24" />
              <Shimmer className="h-4 w-14" />
            </div>
          ))}
          <div className="border-ink/5 mt-2 flex justify-between border-t pt-2.5">
            <Shimmer className="h-5 w-14" />
            <Shimmer className="h-5 w-20" />
          </div>
        </div>
      </div>
    </div>
  );
}
