import { CardSkeleton } from '@/components/oso/states';
import { Skeleton } from '@/components/ui/skeleton';

/** The step machine's real shape: the destination card, the one action. */
export default function DeliveryLoading() {
  return (
    <div className="flex min-h-[calc(100svh-104px)] flex-col justify-between gap-5 py-2" aria-busy>
      <CardSkeleton lines={3} />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-16 w-full rounded-[var(--radius-control)]" />
        <Skeleton className="mx-auto h-4 w-48" />
      </div>
    </div>
  );
}
