import { PageHeaderSkeleton, CardSkeleton, StatCardSkeleton } from '@/components/oso/states';
import { Skeleton } from '@/components/ui/skeleton';

export default function PayoutsLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading payouts">
      <PageHeaderSkeleton />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <Skeleton className="h-14 w-full" />
      <CardSkeleton lines={3} />
      <CardSkeleton lines={3} />
    </div>
  );
}
