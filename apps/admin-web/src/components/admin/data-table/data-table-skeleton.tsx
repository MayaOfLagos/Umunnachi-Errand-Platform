import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

export interface DataTableSkeletonProps {
  columns?: number;
  rows?: number;
  /** Mirror the toolbar (search + two facet chips + view button). */
  toolbar?: boolean;
  /** Number of facet chips in the toolbar mirror. */
  facets?: number;
  className?: string;
}

const WIDTHS = ['w-3/5', 'w-2/5', 'w-4/5', 'w-1/2', 'w-1/3', 'w-2/3'];

/**
 * The shape of a `DataTable` while `loading.tsx` shows. Server-safe.
 *
 *   export default function Loading() { return <PageShell crumbs={…}><DataTableSkeleton columns={6} /></PageShell>; }
 */
export function DataTableSkeleton({
  columns = 5,
  rows = 8,
  toolbar = true,
  facets = 2,
  className,
}: DataTableSkeletonProps) {
  return (
    <div data-slot="data-table-skeleton" className={cn('flex flex-col gap-3', className)} aria-busy>
      {toolbar && (
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-8 w-full sm:w-64" />
          {Array.from({ length: facets }, (_, i) => (
            <Skeleton key={i} className="h-7 w-24" />
          ))}
          <Skeleton className="ml-auto h-7 w-20" />
        </div>
      )}
      <div className="bg-card overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {Array.from({ length: columns }, (_, c) => (
                <TableHead key={c} className="bg-muted/40 px-3">
                  <Skeleton className="h-3 w-16" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: rows }, (_, r) => (
              <TableRow key={r} className="hover:bg-transparent">
                {Array.from({ length: columns }, (_, c) => (
                  <TableCell key={c} className="px-3">
                    <Skeleton className={cn('h-4', WIDTHS[(r + c) % WIDTHS.length])} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-56" />
      </div>
    </div>
  );
}
