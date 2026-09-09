import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Fulfillment' }, { label: 'Runners' }]}>
      <PageHeader
        title="Runners"
        description="The delivery fleet."
        info="Who is online, who is mid-delivery, and who needs attention. A runner shows as online only while their app has reported a position recently."
      />
      <Skeleton className="h-8 w-48" aria-hidden />
      <DataTableSkeleton columns={7} facets={5} />
    </PageShell>
  );
}
