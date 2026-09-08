import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Subscription plans' }]}>
      <PageHeader
        title="Subscription plans"
        description="Plans are never deleted; deactivating hides a plan from vendors and keeps past invoices intact."
      />
      <div className="bg-card overflow-hidden rounded-xl border" aria-busy>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {Array.from({ length: 7 }, (_, c) => (
                <TableCell key={c}>
                  <Skeleton className="h-3 w-16" />
                </TableCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 3 }, (_, r) => (
              <TableRow key={r} className="hover:bg-transparent">
                {Array.from({ length: 7 }, (_, c) => (
                  <TableCell key={c}>
                    <Skeleton className="h-4 w-full max-w-24" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </PageShell>
  );
}
