import { Skeleton } from '@/components/ui/skeleton';

/**
 * Support, in skeleton: the title and hours, the two contact blocks at their
 * real 64px, five order rows and five question rows. The same shape the page
 * lands in, so nothing jumps when the settings arrive.
 */
export default function SupportLoading() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-4 pt-4 md:px-8 md:pt-8" aria-busy="true">
      <Skeleton className="h-8 w-44" />
      <Skeleton className="mt-2.5 h-3 w-40" />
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
