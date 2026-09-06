import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Audit log' }]}>
      <PageHeader
        title="Audit log"
        description="Who did what, when — every admin action across the console, with a before/after diff."
      />
      <DataTableSkeleton columns={6} facets={3} />
    </PageShell>
  );
}
