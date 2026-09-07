import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'People' }, { label: 'Customers' }]}>
      <PageHeader
        title="Customers"
        description="The user directory — who they are, what they've ordered, and where to look them up for support."
      />
      <DataTableSkeleton columns={7} facets={3} />
    </PageShell>
  );
}
