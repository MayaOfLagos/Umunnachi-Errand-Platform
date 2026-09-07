import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Payouts' }]}>
      <PageHeader
        title="Payouts"
        description="Money leaving the platform to runners and vendors. Approving sends a transfer; whatever the provider says is what the row records."
      />
      <DataTableSkeleton columns={8} facets={2} />
    </PageShell>
  );
}
