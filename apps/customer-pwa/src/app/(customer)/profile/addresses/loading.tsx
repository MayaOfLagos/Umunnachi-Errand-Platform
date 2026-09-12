/**
 * Shaped like the real page, never a spinner: the same header, the same hint
 * strip, three address cards the size of real ones. A skeleton that matches
 * makes the page appear to settle; a spinner makes it appear to jump.
 */
export default function AddressesLoading() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse px-5 pb-12 pt-4 md:px-8 md:pt-8">
      <div className="mb-5 flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-ink/5 md:hidden" />
        <div>
          <div className="h-3 w-16 rounded bg-ink/5" />
          <div className="mt-2 h-7 w-48 rounded bg-ink/10" />
        </div>
      </div>

      <div className="mb-5 h-16 rounded-xl bg-orange-50" />

      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-start gap-3 rounded-xl2 bg-white p-4 shadow-soft">
            <div className="h-11 w-11 shrink-0 rounded-xl bg-orange-50" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-28 rounded bg-ink/10" />
              <div className="h-3 w-44 rounded bg-ink/5" />
              <div className="h-3 w-32 rounded bg-ink/5" />
            </div>
            <div className="h-9 w-9 shrink-0 rounded-full bg-ink/5" />
          </div>
        ))}
        <div className="h-14 rounded-xl2 border-2 border-dashed border-ink/10" />
      </div>
    </div>
  );
}
