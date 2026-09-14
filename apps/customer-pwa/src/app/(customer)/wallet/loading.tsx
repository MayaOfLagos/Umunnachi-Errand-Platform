import { Skeleton } from '@/components/ui/skeleton';

/**
 * The wallet's skeleton — the shape of the page, not a spinner. Balance card
 * with two buttons, the three stats, the filter row, one day of ledger rows.
 */
export default function WalletLoading() {
  return (
    <div
      className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8"
      aria-busy="true"
      aria-label="Loading your wallet"
    >
      <div className="mb-6 hidden md:block">
        <Skeleton className="h-9 w-32" />
        <Skeleton className="mt-2 h-4 w-72" />
      </div>

      <div className="rounded-xl2 border-ink/5 border bg-white p-5 md:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="w-full">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-3 h-10 w-48" />
          </div>
          <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
        </div>
        <div className="mt-5 flex gap-2">
          <Skeleton className="h-[52px] flex-1 rounded-2xl" />
          <Skeleton className="h-[52px] flex-1 rounded-2xl" />
        </div>
      </div>

      <div className="divide-ink/5 border-ink/5 mt-3 grid grid-cols-3 divide-x rounded-2xl border bg-white">
        {[0, 1, 2].map((i) => (
          <div key={i} className="px-3 py-3 md:py-4">
            <Skeleton className="mx-auto h-3 w-20" />
            <Skeleton className="mx-auto mt-2 h-5 w-14" />
          </div>
        ))}
      </div>

      <div className="mt-8">
        <Skeleton className="h-7 w-36" />
        <div className="mt-3 flex gap-2 pb-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-10 w-20 shrink-0 rounded-full" />
          ))}
        </div>
        <Skeleton className="mb-2 mt-4 h-3 w-16" />
        <ul className="divide-ink/5 border-ink/5 divide-y overflow-hidden rounded-2xl border bg-white">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="flex items-center gap-3 px-4 py-3">
              <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="h-4 w-16 shrink-0" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
