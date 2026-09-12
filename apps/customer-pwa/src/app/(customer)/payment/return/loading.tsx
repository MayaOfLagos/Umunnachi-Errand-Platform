/**
 * Checking with Paystack takes a round trip, and this is the shape of the
 * answer rather than a spinner over nothing: the medallion, the headline, the
 * sentence, the button.
 */
export default function PaymentReturnLoading() {
  return (
    <div
      className="mx-auto max-w-md px-5 pb-24 pt-10 md:px-8 md:pt-16"
      aria-busy="true"
      aria-label="Checking your payment"
    >
      <div className="rounded-xl2 bg-white p-6 text-center shadow-soft md:p-8">
        <div className="mx-auto h-16 w-16 animate-pulse rounded-full bg-cream-200" />
        <div className="mx-auto mt-4 h-7 w-48 animate-pulse rounded-lg bg-cream-200" />
        <div className="mx-auto mt-3 h-3.5 w-full animate-pulse rounded bg-cream-200/70" />
        <div className="mx-auto mt-2 h-3.5 w-4/5 animate-pulse rounded bg-cream-200/70" />
        <div className="mt-6 h-14 w-full animate-pulse rounded-2xl bg-cream-200" />
      </div>
      <p className="mt-4 text-center text-xs font-semibold text-ink-muted">
        Checking with Paystack. You have not been charged twice.
      </p>
    </div>
  );
}
