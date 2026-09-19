import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Growth' }, { label: 'Referrals' }]}>
      <PageHeader
        title="Referrals"
        description="Who invited who."
        info="Each row pairs an inviter with the person who joined on their link, the reward paid, and anything worth a second look — a shared device, a repeated address, or a burst of sign-ups in a short window."
      />
      {/* The programme card, then the four stat tiles. */}
      <Skeleton className="h-44 w-full rounded-xl" aria-hidden />
      <div className="flex flex-wrap gap-3" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20 min-w-36 flex-1 rounded-xl" />
        ))}
      </div>
      <DataTableSkeleton columns={7} facets={3} />
    </PageShell>
  );
}
