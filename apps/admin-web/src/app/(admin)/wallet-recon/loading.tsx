import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Wallet reconciliation' }]}>
      <PageHeader
        title="Wallet reconciliation"
        description="Does every wallet balance match its transactions? Drift is the gap between the two — money on a wallet that no transaction explains, or a transaction the balance never got."
      />
      <DataTableSkeleton columns={7} facets={2} />
    </PageShell>
  );
}
