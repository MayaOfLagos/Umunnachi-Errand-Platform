import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Vendor requirements' }]}>
      <PageHeader
        title="Onboarding config"
        description="What vendors answer before verification."
        info="Each requirement becomes a question in the vendor's onboarding. Order sets the sequence they see, and deactivating one hides it from new vendors without touching answers already given."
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
