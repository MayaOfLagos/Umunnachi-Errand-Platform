export default function StallsLoading() {
  return (
    <div className="bg-cream text-ink min-h-screen" aria-hidden>
      <div className="border-ink/5 border-b bg-white/85">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3 md:px-8">
          <div className="bg-cream-200 h-7 w-36 animate-pulse rounded-lg" />
          <div className="bg-cream-200 h-11 w-28 animate-pulse rounded-full" />
        </div>
      </div>
      {/* Emerald pill hero */}
      <div className="mx-auto max-w-5xl px-5 pb-12 pt-12 text-center md:px-8">
        <div className="bg-cream-200 mx-auto h-6 w-40 animate-pulse rounded-full" />
        <div className="bg-cream-200 mx-auto mt-4 h-10 w-2/3 animate-pulse rounded-xl" />
        <div className="bg-cream-200 mx-auto mt-4 h-6 w-3/4 animate-pulse rounded-lg" />
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <div className="bg-cream-200 h-[52px] w-52 animate-pulse rounded-full" />
          <div className="bg-cream-200 h-[52px] w-44 animate-pulse rounded-full" />
        </div>
      </div>
      {/* Commission 2-card band */}
      <div className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8">
          <div className="bg-cream-200 h-4 w-28 animate-pulse rounded" />
          <div className="bg-cream-200 mt-2 h-8 w-72 animate-pulse rounded-lg" />
          <div className="mt-8 grid gap-3 sm:grid-cols-2 md:gap-4">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="border-ink/5 shadow-card rounded-3xl border bg-white p-6 md:p-8"
              >
                <div className="bg-cream-200 h-5 w-32 animate-pulse rounded" />
                <div className="bg-cream-200 mt-3 h-8 w-24 animate-pulse rounded-lg" />
                <div className="bg-cream-200 mt-2 h-4 w-full animate-pulse rounded" />
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* 3-step signup */}
      <div className="mx-auto max-w-5xl px-5 py-14 md:px-8">
        <div className="bg-cream-200 h-4 w-28 animate-pulse rounded" />
        <div className="bg-cream-200 mt-2 h-8 w-80 animate-pulse rounded-lg" />
        <div className="mt-8 grid gap-3 sm:grid-cols-3 md:gap-4">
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
