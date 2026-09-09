import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Payouts' }]}>
      <PageHeader
        title="Payouts"
        description="Money going out to runners and vendors."
        info="Approving sends a real bank transfer straight away, and the row records whatever the provider answers. There is no undo — a mistake has to be recovered from the recipient."
      />
      <DataTableSkeleton columns={8} facets={2} />
    </PageShell>
  );
}
