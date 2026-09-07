import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Vendors' }]}>
      <PageHeader
        title="Vendors"
        description="Shops selling on the platform — food, groceries, pharmacy and more."
      />
      <DataTableSkeleton columns={7} facets={5} />
    </PageShell>
  );
}
