import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Wallet reconciliation' }]}>
      <PageHeader
        title="Wallet reconciliation"
        description="Balances that disagree with their transactions."
        info="Drift is the gap between what a wallet says it holds and what its transactions add up to — money the ledger cannot explain, or a transaction the balance never received. Anything other than zero is worth opening."
      />
      <DataTableSkeleton columns={7} facets={2} />
    </PageShell>
  );
}
