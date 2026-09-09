import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Vendors' }]}>
      <PageHeader
        title="Vendors"
        description="Every stall on the platform."
        info="Food, groceries, pharmacy and everything else. Open a vendor to reach their account, billing, verification and audit trail."
      />
      <DataTableSkeleton columns={7} facets={5} />
    </PageShell>
  );
}
