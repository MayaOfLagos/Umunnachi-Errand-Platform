import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Refunds' }]}>
      <PageHeader
        title="Refunds"
        description="Money given back to customers."
        info="A refund is credited to the customer's wallet rather than returned to their card, so it is spent on their next order. The original payment row keeps its own record."
      />
      <DataTableSkeleton columns={7} facets={3} />
    </PageShell>
  );
}
