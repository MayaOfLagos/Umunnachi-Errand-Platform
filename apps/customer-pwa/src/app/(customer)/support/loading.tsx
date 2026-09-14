import { Skeleton } from '@/components/ui/skeleton';

/**
 * Support, in skeleton: the back button, the hours and the title, the two
 * contact blocks at their real 64px, five order rows and five question rows.
 * The same shape the page lands in, so nothing jumps when the settings arrive.
 *
 * One approximation, measured and left: at 320 and 360 "Message us on WhatsApp"
 * wraps to a second line and that block settles at 86px rather than 64. The
 * wrap is a function of the words, not of a breakpoint, so a skeleton cannot
 * follow it without an arbitrary width; 22px on one block at the two narrowest
 * widths is the cheaper error.
 */
export default function SupportLoading() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-4 pt-4 md:px-8 md:pt-8" aria-busy="true">
      <div className="flex items-start gap-3">
        <Skeleton className="mt-0.5 h-11 w-11 shrink-0 rounded-full md:hidden" />
        <div className="min-w-0">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="mt-2 h-8 w-44" />
        </div>
      </div>
      <Skeleton className="mt-3 h-4 w-full max-w-sm" />

      <div className="mt-5 space-y-3">
        <Skeleton className="rounded-xl2 h-16 w-full" />
        <Skeleton className="rounded-xl2 h-16 w-full" />
      </div>

      <div className="mt-8">
        <Skeleton className="h-6 w-56 max-w-[80%]" />
        <Skeleton className="mt-2 h-3 w-64 max-w-[90%]" />
        <div className="divide-ink/5 border-ink/5 mt-3 divide-y overflow-hidden rounded-2xl border bg-white">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 px-3.5 py-3">
              <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-36 max-w-[60%]" />
                <Skeleton className="h-3 w-44 max-w-[75%]" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-8">
        <Skeleton className="h-6 w-44" />
        <div className="divide-ink/5 border-ink/5 mt-3 divide-y overflow-hidden rounded-2xl border bg-white">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <Skeleton className="h-4 w-52 max-w-[80%] flex-1" />
              <Skeleton className="h-4 w-4 shrink-0 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
