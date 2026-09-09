import { Skeleton } from '@/components/ui/skeleton';
import { Card } from '@/components/oso/surface';
import {
  CardSkeleton,
  ListSkeleton,
  PageHeaderSkeleton,
  StatCardSkeleton,
} from '@/components/oso/states';

/** Matches the real page block for block: identity, two stats, verification, nav list. */
export default function AccountLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading">
      <PageHeaderSkeleton />

      <Card className="flex items-center gap-4">
        <Skeleton className="size-14 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3.5 w-44" />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>

      <CardSkeleton lines={2} />
      <ListSkeleton rows={4} />
    </div>
  );
}
