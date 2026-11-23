export default function ReferralsLoading() {
  return (
    <div className="bg-cream text-ink min-h-screen" aria-hidden>
      <div className="border-ink/5 border-b bg-white/85">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3 md:px-8">
          <div className="bg-cream-200 h-7 w-36 animate-pulse rounded-lg" />
          <div className="bg-cream-200 h-11 w-28 animate-pulse rounded-full" />
        </div>
      </div>
      {/* Orange pill hero */}
      <div className="mx-auto max-w-5xl px-5 pb-12 pt-12 text-center md:px-8">
        <div className="bg-cream-200 mx-auto h-6 w-32 animate-pulse rounded-full" />
        <div className="bg-cream-200 mx-auto mt-4 h-10 w-3/4 animate-pulse rounded-xl" />
        <div className="bg-cream-200 mx-auto mt-4 h-6 w-2/3 animate-pulse rounded-lg" />
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <div className="bg-cream-200 h-[52px] w-52 animate-pulse rounded-full" />
          <div className="bg-cream-200 h-[52px] w-40 animate-pulse rounded-full" />
        </div>
      </div>
      {/* Settings-driven amount cards, first highlighted */}
      <div className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
        <div className="grid gap-3 sm:grid-cols-3 md:gap-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="border-ink/5 shadow-card rounded-3xl border bg-white p-6 text-center md:p-8"
            >
              <div className="bg-cream-200 mx-auto h-4 w-20 animate-pulse rounded" />
              <div className="bg-cream-200 mx-auto mt-2 h-8 w-28 animate-pulse rounded-lg" />
            </div>
          ))}
        </div>
      </div>
      {/* 3-step how-it-works */}
      <div className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
        <div className="bg-cream-200 h-4 w-28 animate-pulse rounded" />
        <div className="bg-cream-200 mt-2 h-8 w-64 animate-pulse rounded-lg" />
        <div className="mt-6 grid gap-3 sm:grid-cols-3 md:gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="border-ink/5 shadow-card rounded-3xl border bg-white p-6">
              <div className="bg-cream-200 size-12 animate-pulse rounded-2xl" />
              <div className="bg-cream-200 mt-5 h-5 w-2/3 animate-pulse rounded" />
              <div className="bg-cream-200 mt-2 h-4 w-full animate-pulse rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
