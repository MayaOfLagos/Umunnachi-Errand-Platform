import { cn } from '@/lib/cn';

/**
 * A placeholder block, shaped like the thing that is coming.
 *
 * Never a spinner: a spinner tells you to wait, a skeleton tells you what you
 * are waiting for, and on a 3G phone in Umunnachi that difference is the
 * difference between "loading" and "broken".
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('animate-pulse-soft rounded-lg bg-cream-200', className)}
      aria-hidden="true"
    />
  );
}

/** The loading shape of a `VendorCard`: gradient hero, name, meta row. */
export function VendorCardSkeleton({ compact }: { compact?: boolean }) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl2 bg-white shadow-soft',
        compact ? 'w-64 shrink-0' : 'w-full',
      )}
      aria-hidden="true"
    >
      <Skeleton className={cn('rounded-none', compact ? 'h-32' : 'h-36')} />
      <div className="space-y-2 p-4">
        <Skeleton className="h-4 w-3/5" />
        <Skeleton className="h-3 w-4/5" />
        <div className="flex gap-3 pt-1">
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-12" />
          <Skeleton className="ml-auto h-3 w-20" />
        </div>
      </div>
    </div>
  );
}

/** The loading shape of a `MenuItemRow`: square well, two lines, price row. */
export function MenuItemRowSkeleton() {
  return (
    <div
      className="flex items-center gap-4 rounded-xl2 bg-white p-3 shadow-soft md:p-4"
      aria-hidden="true"
    >
      <Skeleton className="h-20 w-20 shrink-0 rounded-2xl md:h-24 md:w-24" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-3 w-4/5" />
        <div className="flex items-center justify-between pt-1">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-10 w-10 rounded-full" />
        </div>
      </div>
    </div>
  );
}

/** The loading shape of a home-page category tile. */
export function CategoryTileSkeleton() {
  return (
    <div
      className="flex aspect-square flex-col items-start justify-between rounded-xl2 bg-white p-4 shadow-soft"
      aria-hidden="true"
    >
      <Skeleton className="h-14 w-14 rounded-2xl" />
      <div className="w-full space-y-1.5">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-2.5 w-1/2" />
      </div>
    </div>
  );
}
