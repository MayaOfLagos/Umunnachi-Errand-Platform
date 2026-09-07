import { Skeleton } from '@/components/ui/skeleton';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Fulfillment' }, { label: 'Dispatch monitor' }]}>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-32" />
      <Skeleton className="h-9 w-72 max-w-full" />
      <div className="grid gap-3 lg:grid-cols-[42fr_58fr]">
        <Skeleton className="h-[34rem]" />
        <Skeleton className="hidden h-[34rem] lg:block" />
      </div>
    </PageShell>
  );
}
