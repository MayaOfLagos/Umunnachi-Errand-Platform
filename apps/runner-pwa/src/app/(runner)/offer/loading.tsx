import { Skeleton } from '@/components/ui/skeleton';

/** The takeover's real shape: the ring, the route line, the two actions. */
export default function OfferLoading() {
  return (
    <div className="flex min-h-[calc(100svh-104px)] flex-col justify-between gap-8 py-2" aria-busy>
      <div className="flex flex-col items-center gap-6">
        <Skeleton className="size-4 w-24" />
        <Skeleton className="size-[148px] rounded-full" />
        <div className="w-full space-y-3">
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-9 w-32" />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-12 w-full rounded-[var(--radius-control)]" />
        <Skeleton className="h-16 w-full rounded-[var(--radius-control)]" />
      </div>
    </div>
  );
}
