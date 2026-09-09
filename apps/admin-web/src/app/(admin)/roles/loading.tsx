import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'People' }, { label: 'Roles & access' }]}>
      <PageHeader
        title="Roles & access"
        description="Who can sign in here."
        info="A role decides which pages someone reaches and which actions they can take. Changes apply the next time that person loads a page, and every one of them is audited."
      />
      <DataTableSkeleton columns={4} facets={1} />
    </PageShell>
  );
}
