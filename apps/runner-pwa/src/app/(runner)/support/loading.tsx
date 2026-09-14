import { Card } from '@/components/oso/surface';
import { PageHeaderSkeleton } from '@/components/oso/states';
import { Skeleton } from '@/components/ui/skeleton';
import { SUPPORT_TOPICS } from './_lib/topics';

/** The real page block for block: two contact buttons, the hours, the folded questions. */
export default function SupportLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading">
      <PageHeaderSkeleton />

      <Card className="flex flex-col gap-3">
        <Skeleton className="h-14 w-full rounded-[var(--radius-control)]" />
        <Skeleton className="h-14 w-full rounded-[var(--radius-control)]" />
        <Skeleton className="h-12 w-full rounded-[var(--radius-control)]" />
      </Card>

      <div>
        <Skeleton className="mb-2 h-3 w-36" />
        <div className="flex flex-col gap-2.5">
          {SUPPORT_TOPICS.map((topic) => (
            <Card key={topic.question} className="flex min-h-14 items-center">
              <Skeleton className="h-4 w-3/4" />
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
