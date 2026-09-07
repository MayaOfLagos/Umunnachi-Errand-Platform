import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'People' }, { label: 'Roles & access' }]}>
      <PageHeader
        title="Roles & access"
        description="Who can sign in to the admin console, and what they can do once they're in."
      />
      <DataTableSkeleton columns={4} facets={1} />
    </PageShell>
  );
}
