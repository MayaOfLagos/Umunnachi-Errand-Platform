/**
 * The wallet's skeleton — the shape of the page, not a spinner. Balance card,
 * two buttons, three stats, the banner, the filter row, five ledger rows.
 */
export default function WalletLoading() {
  return (
    <div
      className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8"
      aria-busy="true"
      aria-label="Loading your wallet"
    >
      <div className="mb-6 hidden md:block">
        <div className="bg-cream-200 h-8 w-32 animate-pulse rounded-lg" />
        <div className="bg-cream-200/70 mt-2 h-4 w-56 animate-pulse rounded" />
      </div>

      <div className="rounded-xl2 bg-ink/90 shadow-float p-6 md:p-8">
        <div className="flex items-start justify-between">
          <div className="w-full">
            <div className="h-3 w-28 animate-pulse rounded bg-white/20" />
            <div className="mt-3 h-10 w-48 animate-pulse rounded-lg bg-white/20" />
          </div>
          <div className="h-12 w-12 shrink-0 animate-pulse rounded-2xl bg-white/10" />
        </div>
        <div className="mt-6 flex gap-2">
          <div className="h-11 flex-1 animate-pulse rounded-xl bg-white/20" />
          <div className="h-11 flex-1 animate-pulse rounded-xl bg-white/10" />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-xl2 shadow-soft bg-white p-3 md:p-4">
            <div className="bg-cream-200 mx-auto h-3 w-20 animate-pulse rounded" />
            <div className="bg-cream-200/70 mx-auto mt-2 h-4 w-14 animate-pulse rounded" />
          </div>
        ))}
      </div>

      <div className="rounded-xl2 bg-cream-200 mt-4 h-[76px] animate-pulse" />

      <div className="mt-8">
        <div className="bg-cream-200 mb-3 h-6 w-36 animate-pulse rounded-lg" />
        <div className="flex gap-2 pb-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-cream-200 h-8 w-20 shrink-0 animate-pulse rounded-full" />
          ))}
        </div>
        <ul className="mt-3 space-y-2 pb-6">
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className="rounded-xl2 shadow-soft flex items-center gap-3 bg-white p-4">
              <div className="bg-cream-200 h-10 w-10 shrink-0 animate-pulse rounded-xl" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="bg-cream-200 h-3.5 w-40 animate-pulse rounded" />
                <div className="bg-cream-200/70 h-3 w-28 animate-pulse rounded" />
              </div>
              <div className="bg-cream-200 h-4 w-16 shrink-0 animate-pulse rounded" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
