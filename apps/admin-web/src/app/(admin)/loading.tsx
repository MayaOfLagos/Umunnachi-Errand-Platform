import { AdminHeader } from '@/components/admin-header';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Mirrors the dashboard: four stat widgets, a 3/2 chart row, then two tables.
 * The dashboard fans out several queries, so this is the one page where the
 * wait is long enough to be worth drawing.
 */
export default function DashboardLoading() {
  return (
    <>
      <AdminHeader crumbs={[{ label: 'Overview' }, { label: 'Dashboard' }]} />

      <div className="flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6" aria-busy>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Card key={i} className="gap-0 overflow-hidden py-0">
              <div className="flex items-center justify-between gap-4 p-5">
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-7 w-28" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="size-12 shrink-0 rounded-xl" />
              </div>
              <div className="bg-muted/40 border-t px-5 py-2.5">
                <Skeleton className="mx-auto h-3 w-24" />
              </div>
            </Card>
          ))}
        </div>

        <div className="grid gap-4 md:gap-6 lg:grid-cols-5">
          {[3, 2].map((span) => (
            <Card key={span} className={span === 3 ? 'lg:col-span-3' : 'lg:col-span-2'}>
              <CardHeader className="gap-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-48" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-56 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
          {[0, 1].map((card) => (
            <Card key={card} className="gap-0 py-0">
              <CardHeader className="border-b py-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-52" />
                  </div>
                  <Skeleton className="h-3 w-16" />
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 py-4">
                {Array.from({ length: 5 }, (_, row) => (
                  <div key={row} className="flex items-center justify-between gap-4">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Skeleton className="size-8 shrink-0 rounded-full" />
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <Skeleton className="h-3.5 w-2/5" />
                        <Skeleton className="h-3 w-1/4" />
                      </div>
                    </div>
                    <Skeleton className="h-4 w-16 shrink-0" />
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
