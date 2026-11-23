export default function HomeLoading() {
  return (
    <div className="bg-cream text-ink min-h-screen" aria-hidden>
      <div className="border-ink/5 border-b bg-white/85">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3 md:px-8">
          <div className="bg-cream-200 h-7 w-36 animate-pulse rounded-lg" />
          <div className="flex items-center gap-2">
            <div className="bg-cream-200 hidden h-9 w-56 animate-pulse rounded-full md:block" />
            <div className="bg-cream-200 h-11 w-28 animate-pulse rounded-full" />
          </div>
        </div>
      </div>
      {/* Hero jumbotron */}
      <div className="mx-auto max-w-5xl px-5 pt-6 md:px-8">
        <div className="bg-ink rounded-[28px] p-6 text-center md:p-10">
          <div className="mx-auto h-6 w-44 animate-pulse rounded-full bg-white/10" />
          <div className="mx-auto mt-4 h-10 w-3/4 animate-pulse rounded-xl bg-white/10" />
          <div className="mx-auto mt-3 h-10 w-2/3 animate-pulse rounded-xl bg-white/10" />
          <div className="mx-auto mt-6 h-14 w-full max-w-xl animate-pulse rounded-full bg-white/10" />
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <div className="h-12 w-44 animate-pulse rounded-full bg-white/10" />
            <div className="h-12 w-44 animate-pulse rounded-full bg-white/10" />
          </div>
        </div>
      </div>
      {/* Coverage marquee */}
      <div className="mx-auto max-w-5xl px-5 pt-8 md:px-8">
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-cream-200 h-9 w-36 shrink-0 animate-pulse rounded-full" />
          ))}
        </div>
      </div>
      {/* Category bento + steps bands */}
      <div className="mx-auto max-w-5xl px-5 py-12 md:px-8">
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
        <div className="bg-cream-200 mt-10 h-8 w-64 animate-pulse rounded-lg" />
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
