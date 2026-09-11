import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';

/** Shaped like the real page: header, the check banner, the two cards, three ledgers. */
export default function Loading() {
  return (
    <PageShell
      crumbs={[
        { label: 'Overview' },
        { label: 'Live orders', href: '/orders' },
        { label: '…' },
        { label: 'Money' },
      ]}
    >
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-80" />
      </div>

      <Skeleton className="h-16 w-full rounded-xl" />

      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 rounded-xl lg:col-span-2" />
        <Skeleton className="h-72 rounded-xl" />
      </div>

      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      ))}
    </PageShell>
  );
}
