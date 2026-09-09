import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Audit log' }]}>
      <PageHeader
        title="Audit log"
        description="Every admin action, newest first."
        info="One row per action taken in this console, with the before and after values of whatever changed. Nothing here can be edited or removed."
      />
      <DataTableSkeleton columns={6} facets={3} />
    </PageShell>
  );
}
