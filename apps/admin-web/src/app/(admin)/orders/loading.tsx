import { Skeleton } from '@/components/ui/skeleton';
import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Operations' }, { label: 'Live orders' }]}>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <DataTableSkeleton columns={9} />
    </PageShell>
  );
}
