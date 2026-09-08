import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Surface } from '@/components/ahia/surface';
import { cn } from '@/lib/utils';

export interface DataTableSkeletonProps {
  columns?: number;
  rows?: number;
  /** Mirror the toolbar (search + facet pills). */
  toolbar?: boolean;
  facets?: number;
  className?: string;
}

const WIDTHS = ['w-3/5', 'w-2/5', 'w-4/5', 'w-1/2', 'w-1/3', 'w-2/3'];

/**
 * The shape of a `DataTable` while `loading.tsx` shows. Server-safe.
 *
 *   export default function Loading() { return <DataTableSkeleton columns={5} />; }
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
          <Skeleton className="rounded-control h-10 w-full sm:w-72" />
          {Array.from({ length: facets }, (_, i) => (
            <Skeleton key={i} className="rounded-pill h-8 w-24" />
          ))}
        </div>
      )}
      <Surface padded={false} className="overflow-hidden">
        <Table>
          <TableHeader className="[&_tr]:border-0">
            <TableRow className="bg-surface-2 hover:bg-surface-2">
              {Array.from({ length: columns }, (_, c) => (
                <TableHead key={c} className="h-10 px-4 first:pl-5">
                  <Skeleton className="h-2.5 w-14" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: rows }, (_, r) => (
              <TableRow key={r} className="border-hairline hover:bg-transparent">
                {Array.from({ length: columns }, (_, c) => (
                  <TableCell key={c} className="px-4 py-3 first:pl-5">
                    <Skeleton className={cn('h-4', WIDTHS[(r + c) % WIDTHS.length])} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Surface>
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-56" />
      </div>
    </div>
  );
}
