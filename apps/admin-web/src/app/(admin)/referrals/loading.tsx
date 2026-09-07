import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Growth' }, { label: 'Referrals' }]}>
      <PageHeader
        title="Referrals"
        description="Who is inviting who — reward payouts and the fraud signals to watch."
      />
      <div className="flex flex-wrap gap-3" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20 min-w-36 flex-1 rounded-xl" />
        ))}
      </div>
      <DataTableSkeleton columns={7} facets={3} />
    </PageShell>
  );
}
