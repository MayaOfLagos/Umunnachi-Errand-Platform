import { CardSkeleton } from '@/components/oso/states';
import { Skeleton } from '@/components/ui/skeleton';

/** The real shape: one card of explanation, one action pinned low. */
export default function CancelledDeliveryLoading() {
  return (
    <div className="flex min-h-[calc(100svh-104px)] flex-col justify-between gap-5 py-2" aria-busy>
      <div className="flex flex-1 flex-col justify-center gap-4">
        <CardSkeleton lines={4} />
        <Skeleton className="mx-1 h-4 w-64" />
      </div>
      <Skeleton className="h-16 w-full rounded-[var(--radius-control)]" />
    </div>
  );
}
