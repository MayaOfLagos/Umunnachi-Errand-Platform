/**
 * Checkout's skeleton — the shape of the page, not a spinner: the header, the
 * address card, three payment options, the summary, and the sticky button.
 */
export default function CheckoutLoading() {
  return (
    <div
      className="mx-auto max-w-3xl px-5 pb-32 pt-4 md:px-8 md:pt-8"
      aria-busy="true"
      aria-label="Loading checkout"
    >
      <div className="mb-6 flex items-center gap-3">
        <div className="bg-cream-200 h-10 w-10 shrink-0 animate-pulse rounded-full md:hidden" />
        <div>
          <div className="bg-cream-200 h-3 w-20 animate-pulse rounded" />
          <div className="bg-cream-200 mt-2 h-7 w-44 animate-pulse rounded-lg" />
        </div>
      </div>

      <div className="space-y-5">
        {/* Deliver to */}
        <section className="rounded-xl2 shadow-soft bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="bg-cream-200 h-3.5 w-24 animate-pulse rounded" />
            <div className="bg-cream-200 h-3.5 w-14 animate-pulse rounded" />
          </div>
          <div className="flex items-start gap-3">
            <div className="bg-cream-200 h-11 w-11 shrink-0 animate-pulse rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="bg-cream-200 h-4 w-24 animate-pulse rounded" />
              <div className="bg-cream-200/70 h-3.5 w-48 animate-pulse rounded" />
              <div className="bg-cream-200/70 h-3 w-36 animate-pulse rounded" />
            </div>
          </div>
        </section>

        {/* Payment method */}
        <section className="rounded-xl2 shadow-soft bg-white p-5">
          <div className="bg-cream-200 mb-3 h-3.5 w-32 animate-pulse rounded" />
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="border-ink/5 flex items-center gap-3 rounded-xl border-2 p-3">
                <div className="bg-cream-200 h-10 w-10 shrink-0 animate-pulse rounded-lg" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="bg-cream-200 h-3.5 w-28 animate-pulse rounded" />
                  <div className="bg-cream-200/70 h-3 w-20 animate-pulse rounded" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Order summary */}
        <section className="rounded-xl2 shadow-soft bg-white p-5">
          <div className="bg-cream-200 mb-3 h-3.5 w-28 animate-pulse rounded" />
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center justify-between">
                <div className="bg-cream-200 h-3.5 w-28 animate-pulse rounded" />
                <div className="bg-cream-200 h-3.5 w-16 animate-pulse rounded" />
              </div>
            ))}
            <div className="bg-ink/5 my-2 h-px" />
            <div className="flex items-center justify-between">
              <div className="bg-cream-200 h-5 w-16 animate-pulse rounded" />
              <div className="bg-cream-200 h-6 w-24 animate-pulse rounded" />
            </div>
          </div>
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-lg px-5 md:static md:mt-6 md:max-w-none md:px-0">
        <div className="bg-cream-200 h-14 w-full animate-pulse rounded-2xl" />
      </div>
    </div>
  );
}
