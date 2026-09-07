import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Payments' }]}>
      <PageHeader
        title="Payments"
        description="Every payment intent the platform has raised — what the provider charged, what settled, and what came back as a refund."
      />
      <DataTableSkeleton columns={8} facets={4} />
    </PageShell>
  );
}
