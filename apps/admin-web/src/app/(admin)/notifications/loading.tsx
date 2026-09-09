import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Growth' }, { label: 'Notifications sent' }]}>
      <PageHeader
        title="Notifications sent"
        description="Every message the platform sent."
        info="Push, SMS, WhatsApp, email and in-app messages with the delivery result beside each one. Check here first when someone says a code or an update never arrived."
      />
      <div className="flex flex-wrap gap-3" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-20 min-w-36 flex-1 rounded-xl" />
        ))}
      </div>
      <DataTableSkeleton columns={7} facets={3} />
    </PageShell>
  );
}
