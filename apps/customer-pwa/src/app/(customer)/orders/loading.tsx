/**
 * Shaped like the real page: heading, four filter pills, then order cards with
 * the same 56px tile, three text lines and a trailing chevron. A spinner tells
 * the customer to wait; this tells them what is about to be there.
 */
import type { CSSProperties } from 'react';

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

export default function OrdersLoading() {
  return (
    <div
      className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8"
      aria-busy="true"
      aria-label="Loading your orders"
    >
      <div className="mb-6">
        <Shimmer className="h-8 w-44 md:h-9" />
        <Shimmer className="mt-2 h-4 w-36" />
      </div>

      <div className="-mx-5 mb-6 flex gap-2 px-5 md:mx-0 md:px-0">
        {[64, 76, 104, 96].map((w, i) => (
          <Shimmer key={i} className="h-9 shrink-0 rounded-full" style={{ width: w }} />
        ))}
      </div>

      <ul className="space-y-3">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="rounded-xl2 shadow-soft flex items-center gap-4 bg-white p-4">
            <Shimmer className="h-14 w-14 shrink-0 rounded-2xl" />
            <div className="min-w-0 flex-1">
              <Shimmer className="h-4 w-40 max-w-[70%]" />
              <Shimmer className="mt-1.5 h-3 w-32 max-w-[55%]" />
              <div className="mt-2.5 flex items-center gap-2">
                <Shimmer className="h-6 w-24 rounded-full" />
                <Shimmer className="h-3 w-14" />
              </div>
            </div>
            <Shimmer className="h-4 w-4 shrink-0" />
          </li>
        ))}
      </ul>
    </div>
  );
}
