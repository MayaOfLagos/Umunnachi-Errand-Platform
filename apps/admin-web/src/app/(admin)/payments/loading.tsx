import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Payments' }]}>
      <PageHeader
        title="Payments"
        description="What customers paid, and what settled."
        info="One row per payment intent with the provider's own result beside it. A row that never settled usually means the customer abandoned checkout rather than anything failing on our side."
      />
      <DataTableSkeleton columns={8} facets={4} />
    </PageShell>
  );
}
