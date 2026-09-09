import { Skeleton } from '@/components/ui/skeleton';
import { CardSkeleton, PageHeaderSkeleton } from '@/components/oso/states';

/** Matches the wizard: a progress bar, a row of step dots, one step card. */
export default function OnboardingLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy aria-label="Loading">
      <PageHeaderSkeleton />

      <div className="flex items-center gap-3">
        <Skeleton className="h-2 flex-1 rounded-full" />
        <Skeleton className="h-3.5 w-20" />
      </div>

      <div className="flex gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="size-8 shrink-0 rounded-full" />
        ))}
      </div>

      <CardSkeleton lines={3} />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}
