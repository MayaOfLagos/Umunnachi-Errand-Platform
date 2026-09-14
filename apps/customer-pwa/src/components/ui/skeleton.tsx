import { cn } from '@/lib/cn';

/**
 * A placeholder block, shaped like the thing that is coming.
 *
 * Never a spinner: a spinner tells you to wait, a skeleton tells you what you
 * are waiting for, and on a 3G phone in Umunnachi that difference is the
 * difference between "loading" and "broken". Every shape here matches the
 * component it stands in for, so nothing jumps when the real one arrives.
 */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('animate-pulse-soft bg-cream-200 rounded-lg', className)}
      aria-hidden="true"
    />
  );
}

/** The grid card of a stall: 4:3 stage, icon tile, two-line name, tags, meta. */
export function VendorCardSkeleton() {
  return (
    <div className="border-ink/5 overflow-hidden rounded-2xl border bg-white" aria-hidden="true">
      <div className="relative aspect-[4/3]">
        <Skeleton className="absolute inset-0 rounded-none" />
        <div className="border-ink/5 absolute -bottom-3 left-2.5 h-11 w-11 rounded-xl border bg-white" />
      </div>
      <div className="space-y-2 px-3 pb-3 pt-5">
        <Skeleton className="h-3.5 w-4/5" />
        <Skeleton className="h-3.5 w-1/2" />
        <Skeleton className="h-3 w-3/4" />
        <Skeleton className="h-2.5 w-2/5" />
      </div>
    </div>
  );
}

/** The grid card of an item: square stage, price, two-line name. */
export function ProductCardSkeleton() {
  return (
    <div className="border-ink/5 overflow-hidden rounded-2xl border bg-white" aria-hidden="true">
      <Skeleton className="aspect-square rounded-none" />
      <div className="space-y-2 p-3">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
    </div>
  );
}

/** The grid itself, so a route's `loading.tsx` uses the same columns as the page. */
export function GridSkeleton({
  count = 6,
  kind = 'vendor',
  className,
}: {
  count?: number;
  kind?: 'vendor' | 'product';
  className?: string;
}) {
  const Cell = kind === 'vendor' ? VendorCardSkeleton : ProductCardSkeleton;
  return (
    <div className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4', className)}>
      {Array.from({ length: count }, (_, i) => (
        <Cell key={i} />
      ))}
    </div>
  );
}

/** The loading shape of a `MenuItemRow`: square well, two lines, price row. */
export function MenuItemRowSkeleton() {
  return (
    <div
      className="border-ink/5 flex items-center gap-4 rounded-2xl border bg-white p-3"
      aria-hidden="true"
    >
      <Skeleton className="h-20 w-20 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-3 w-4/5" />
        <div className="flex items-center justify-between pt-1">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-9 w-9 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/** A home-page category tile: fixed height, icon top, label bottom. */
export function CategoryTileSkeleton() {
  return (
    <div
      className="bg-cream-100 flex h-[84px] flex-col justify-between rounded-2xl p-3"
      aria-hidden="true"
    >
      <Skeleton className="bg-cream-200 h-5 w-5 rounded-md" />
      <Skeleton className="h-3 w-3/4" />
    </div>
  );
}
