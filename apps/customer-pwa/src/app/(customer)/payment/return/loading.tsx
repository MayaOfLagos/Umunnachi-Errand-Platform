import { Skeleton } from '@/components/ui/skeleton';

/**
 * Checking with Paystack takes a round trip, and this is the shape of the
 * answer rather than a spinner over nothing: the railed card, the eyebrow, the
 * headline, the sentence, the button.
 */
export default function PaymentReturnLoading() {
  return (
    <div
      className="mx-auto max-w-md px-5 pb-24 pt-6 md:px-8 md:pt-16"
      aria-busy="true"
      aria-label="Checking your payment"
    >
      <div className="border-ink/5 relative overflow-hidden rounded-2xl border bg-white py-5 pl-[22px] pr-5">
        <span aria-hidden="true" className="bg-cream-200 absolute inset-y-0 left-0 w-1" />
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-44" />
          </div>
          <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
        </div>
        <div className="mt-3 space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
        <Skeleton className="mt-5 h-[52px] w-full rounded-2xl" />
      </div>
      <p className="text-body-sm text-ink-muted mt-4 text-center font-semibold">
        Checking with Paystack. You have not been charged twice.
      </p>
    </div>
  );
}
