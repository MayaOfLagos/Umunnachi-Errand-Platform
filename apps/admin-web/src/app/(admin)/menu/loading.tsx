import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Menu items' }]}>
      <PageHeader
        title="Menu items"
        description="Menu dishes and grocery/pharmacy stock across every vendor."
      />
      <DataTableSkeleton columns={8} facets={4} />
    </PageShell>
  );
}
