import { ListSkeleton, PageHeaderSkeleton } from '@/components/oso/states';
import { Skeleton } from '@/components/ui/skeleton';

export default function TripsLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading trips">
      <PageHeaderSkeleton />
      <div className="flex gap-2">
        <Skeleton className="h-8 w-14 rounded-full" />
        <Skeleton className="h-8 w-20 rounded-full" />
        <Skeleton className="h-8 w-16 rounded-full" />
        <Skeleton className="h-8 w-20 rounded-full" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-16" />
        <ListSkeleton rows={4} />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-20" />
        <ListSkeleton rows={3} />
      </div>
    </div>
  );
}
