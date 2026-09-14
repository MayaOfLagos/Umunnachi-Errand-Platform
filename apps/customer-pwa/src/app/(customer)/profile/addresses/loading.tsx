import { Skeleton } from '@/components/ui/skeleton';

/** Saved addresses, in skeleton: header, the hint strip, three rows, the add button. */
export default function AddressesLoading() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-12 pt-4 md:px-8 md:pt-8">
      <div className="mb-5 flex items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-full md:hidden" />
        <div>
          <Skeleton className="h-3 w-16" />
          <Skeleton className="mt-2 h-7 w-48" />
        </div>
      </div>
      <Skeleton className="bg-cream-100 mb-5 h-[72px] rounded-2xl" />
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="border-ink/5 flex items-start gap-3 rounded-2xl border bg-white p-4"
          >
            <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-44" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          </div>
        ))}
        <Skeleton className="h-[52px] rounded-2xl" />
      </div>
    </div>
  );
}
