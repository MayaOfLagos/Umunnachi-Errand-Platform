import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Menu items' }]}>
      <PageHeader
        title="Menu items"
        description="Every item, across all vendors."
        info="Dishes, groceries and pharmacy stock from every stall in one list. Vendors manage their own items — this view is for spotting pricing or availability problems platform-wide."
      />
      <DataTableSkeleton columns={8} facets={4} />
    </PageShell>
  );
}
