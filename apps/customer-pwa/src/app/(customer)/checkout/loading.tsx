import { Skeleton } from '@/components/ui/skeleton';

/**
 * Checkout's skeleton — the shape of the page, not a spinner: the header, the
 * four sections in their real order, and the button pinned where the real one
 * lands. A skeleton that does not match the page it precedes is a layout shift
 * with extra steps.
 */
export default function CheckoutLoading() {
  return (
    <div
      className="mx-auto max-w-3xl px-5 pb-28 pt-4 md:px-8 md:pb-0 md:pt-8"
      aria-busy="true"
      aria-label="Loading checkout"
    >
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-full md:hidden" />
        <div className="space-y-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-44" />
        </div>
      </div>

      <div className="mt-7 space-y-7">
        {/* Deliver to */}
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-14" />
          </div>
          <div className="border-ink/5 flex items-start gap-3 rounded-2xl border bg-white p-4">
            <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-48" />
              <Skeleton className="h-3 w-36" />
            </div>
          </div>
        </section>

        {/* Your order */}
        <section>
          <Skeleton className="mb-3 h-5 w-28" />
          <Skeleton className="h-14 w-full rounded-2xl" />
        </section>

        {/* Payment method */}
        <section>
          <Skeleton className="mb-3 h-5 w-36" />
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="border-ink/5 flex items-center gap-3 rounded-2xl border bg-white p-3"
              >
                <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* What you pay */}
        <section>
          <Skeleton className="mb-3 h-5 w-32" />
          <div className="border-ink/5 space-y-3 rounded-2xl border bg-white p-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-6 w-32" />
          </div>
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] z-20 mx-auto max-w-lg px-5 md:static md:mt-7 md:flex md:max-w-none md:justify-end md:px-0">
        <Skeleton className="h-[52px] w-full rounded-2xl md:w-72" />
      </div>
    </div>
  );
}
