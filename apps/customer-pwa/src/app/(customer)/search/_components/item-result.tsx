import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight } from 'lucide-react';
import type { CatalogueItem } from '@/lib/catalogue/types';
import { itemGradient, itemIcon, unitLabel } from '@/lib/catalogue/presentation';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';

/**
 * An item in the search results. It links to the stall rather than adding
 * anything, because the price and the minimum basket both belong to that stall
 * and a customer should see them before they commit.
 */
export function ItemResult({ item }: { item: CatalogueItem }) {
  const Icon = itemIcon(item);
  const unit = unitLabel(item.unit);

  return (
    <Link
      href={`/vendor/${item.vendorId}` as Route}
      className={cn(
        'flex items-center gap-3 rounded-xl2 bg-white p-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-pop',
        !item.canOrder && 'opacity-60',
      )}
    >
      <span
        className={cn(
          'grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-soft',
          itemGradient(item),
        )}
      >
        <Icon className="h-6 w-6" strokeWidth={1.5} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-bold text-ink">{item.name}</p>
        <p className="truncate text-xs text-ink-muted">{item.vendorName}</p>
        <p className="mt-0.5 text-sm font-bold text-ink">
          {formatNaira(item.priceKobo)}
          {unit && <span className="ml-1 text-xs font-semibold text-ink-muted">{unit}</span>}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {!item.canOrder && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
            {item.isOutOfStock ? 'Sold out' : 'Closed'}
          </span>
        )}
        <ChevronRight className="h-4 w-4 text-ink-faint" />
      </div>
    </Link>
  );
}
