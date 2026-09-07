import { Skeleton } from '@/components/ui/skeleton';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell
      crumbs={[{ label: 'Operations' }, { label: 'Live orders', href: '/orders' }, { label: '…' }]}
    >
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Skeleton className="h-80" />
          <Skeleton className="h-48" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-56" />
          <Skeleton className="h-64" />
        </div>
      </div>
    </PageShell>
  );
}
