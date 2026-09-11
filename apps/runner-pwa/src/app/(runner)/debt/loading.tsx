import { CardSkeleton, ListSkeleton, PageHeaderSkeleton } from '@/components/oso/states';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shaped like the real page: the balance card with its five rows, the repay
 * button, then the ledger. Never a spinner (`01-DESIGN.md` §11) — the blocks
 * are the same sizes as the content, so nothing jumps when it lands.
 */
export default function DebtLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading what you owe">
      <PageHeaderSkeleton />
      <CardSkeleton lines={5} />
      <Skeleton className="h-14 w-full rounded-[var(--radius-control)]" />
      <ListSkeleton rows={4} />
    </div>
  );
}
