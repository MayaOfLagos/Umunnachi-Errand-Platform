import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';

/** Shaped like the real page: header, four stat cards, the tab strip, the chart, the lever table. */
export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Revenue' }]}>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-72" />
        <Skeleton className="h-3 w-56" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[7.5rem] w-full rounded-xl" />
        ))}
      </div>

      <Skeleton className="h-4 w-96" />

      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-24 shrink-0 rounded-md" />
        ))}
      </div>

      <Skeleton className="h-[22rem] w-full rounded-xl" />

      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </PageShell>
  );
}
