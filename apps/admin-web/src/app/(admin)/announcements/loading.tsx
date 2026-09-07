import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Announcements' }]}>
      <PageHeader
        title="Announcements"
        description="Broadcast messages that show as an in-app banner to customers, runners, vendors or admins."
      />
      <DataTableSkeleton columns={7} facets={2} />
    </PageShell>
  );
}
