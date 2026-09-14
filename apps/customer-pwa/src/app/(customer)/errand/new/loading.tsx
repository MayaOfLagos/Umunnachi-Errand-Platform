/**
 * The errand form's shape while `customer_errand_options` is in flight — the
 * same blocks in the same order, never a spinner (00-BRIEF.md #9). Nothing here
 * animates a number: an empty price box is honest about the fact that the
 * server has not priced anything yet.
 */
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse px-5 pb-44 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="border-ink/5 h-11 w-11 rounded-full border bg-white md:hidden" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="bg-cream-200 h-8 w-8 rounded-xl" />
            <div className="bg-cream-200 h-3 w-40 rounded" />
          </div>
          <div className="bg-cream-200 mt-2 h-7 w-52 rounded md:h-8" />
        </div>
      </div>

      <div className="space-y-5">
        {/* description */}
        <div className="border-ink/5 rounded-2xl border bg-white p-4">
          <div className="space-y-2">
            <div className="bg-cream-200 h-3.5 w-full rounded" />
            <div className="bg-cream-200 h-3.5 w-11/12 rounded" />
            <div className="bg-cream-200 h-3.5 w-4/5 rounded" />
          </div>
          <div className="border-ink/5 mt-6 flex items-center justify-between border-t pt-3">
            <div className="bg-cream-200 h-3 w-44 rounded" />
            <div className="bg-cream-200 h-3 w-10 rounded" />
          </div>
        </div>

        {/* suggestions */}
        <div>
          <div className="bg-cream-200 mb-2 h-3 w-32 rounded" />
          <div className="flex flex-wrap gap-2">
            {[28, 22, 26, 20, 18, 22].map((w, i) => (
              <div
                key={i}
                className="border-ink/10 h-11 rounded-full border bg-white"
                style={{ width: `${w * 4}px` }}
              />
            ))}
          </div>
        </div>

        {/* spending limit */}
        <div className="border-ink/5 rounded-2xl border bg-white p-4">
          <div className="bg-cream-200 h-3 w-28 rounded" />
          <div className="bg-cream-200 mt-3 h-9 w-40 rounded" />
          <div className="bg-cream-100 mt-4 h-12 rounded-lg" />
        </div>

        {/* deliver to */}
        <div className="border-ink/5 rounded-2xl border bg-white p-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-orange-50" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="bg-cream-200 h-3.5 w-24 rounded" />
              <div className="bg-cream-200 h-3 w-48 rounded" />
            </div>
          </div>
          <div className="mt-4 space-y-3">
            <div className="bg-cream-100 h-12 rounded-xl" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="bg-cream-100 h-12 rounded-xl" />
              <div className="bg-cream-100 h-12 rounded-xl" />
            </div>
            <div className="bg-cream-100 h-12 rounded-xl" />
            <div className="border-ink/10 h-12 rounded-xl border border-dashed" />
          </div>
        </div>

        {/* price */}
        <div className="bg-cream-100 rounded-2xl p-4">
          <div className="bg-cream-200 h-3 w-24 rounded" />
          <div className="bg-cream-200 mt-3 h-8 w-32 rounded" />
          <div className="mt-4 h-16 rounded-xl bg-white" />
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] z-20 mx-auto max-w-lg px-5 md:static md:mt-6 md:max-w-none md:px-0">
        <div className="h-14 w-full rounded-2xl bg-orange-200/60" />
      </div>
    </div>
  );
}
