import { Skeleton } from '@/components/ui/skeleton';
import { Card } from '@/components/oso/surface';
import { CardSkeleton, PageHeaderSkeleton } from '@/components/oso/states';

/** Matches the real page: avatar row, then three form cards. */
export default function ProfileLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy aria-label="Loading">
      <PageHeaderSkeleton />
      <Card className="flex items-center gap-4">
        <Skeleton className="size-16 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3.5 w-24" />
        </div>
      </Card>
      <CardSkeleton lines={1} />
      <CardSkeleton lines={1} />
      <CardSkeleton lines={2} />
    </div>
  );
}
