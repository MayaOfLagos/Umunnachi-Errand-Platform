import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'KYC review' }]}>
      <PageHeader
        title="KYC review"
        description="Waiting submissions first."
        info="A vendor completes Know-Your-Vendor and a runner completes Know-Your-Runner before they can sell or ride. Approving marks the account verified — for a runner, that is what lets them go online; rejecting or asking for changes sends it back with your note. An approved account can still be reviewed again if something turns up later."
      />
      <div className="bg-card overflow-hidden rounded-xl border" aria-busy>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {Array.from({ length: 6 }, (_, c) => (
                <TableCell key={c}>
                  <Skeleton className="h-3 w-16" />
                </TableCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 6 }, (_, r) => (
              <TableRow key={r} className="hover:bg-transparent">
                {Array.from({ length: 6 }, (_, c) => (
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
