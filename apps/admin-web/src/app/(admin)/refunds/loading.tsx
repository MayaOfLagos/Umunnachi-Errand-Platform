import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Refunds' }]}>
      <PageHeader
        title="Refunds"
        description="Money given back to customers. A refund is credited to the customer's wallet, so they can spend it on their next order."
      />
      <DataTableSkeleton columns={7} facets={3} />
    </PageShell>
  );
}
