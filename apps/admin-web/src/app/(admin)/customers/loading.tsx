import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'People' }, { label: 'Customers' }]}>
      <PageHeader
        title="Customers"
        description="Everyone who has signed up."
        info="Look a customer up by name or phone when they contact support. Each row opens their order history, wallet and any disputes."
      />
      <DataTableSkeleton columns={7} facets={3} />
    </PageShell>
  );
}
