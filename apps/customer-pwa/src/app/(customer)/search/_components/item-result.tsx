import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight } from 'lucide-react';
import type { CatalogueItem } from '@/lib/catalogue/types';
import { CATEGORY_META, itemIcon, unitSuffix } from '@/lib/catalogue/presentation';
import { Stage } from '@/components/ui/stage';
import { Pill } from '@/components/ui/pill';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';

/**
 * An item in the search results: the product card as a row, because a list is
 * the right shape for results you are scanning against a word you typed.
 *
 * It links to the stall rather than adding anything, because the price and the
 * minimum basket both belong to that stall and a customer should see them
 * before they commit. So there is no add button here and the chevron is
 * honest about where the tap goes.
 */
export function ItemResult({ item }: { item: CatalogueItem }) {
  const Icon = itemIcon(item);
  const unit = unitSuffix(item.name, item.unit);
  const meta = CATEGORY_META[item.vendorCategory];

  return (
    <Link
      href={`/vendor/${item.vendorId}` as Route}
      className="border-ink/5 flex items-center gap-3 rounded-2xl border bg-white p-2.5 transition active:scale-[0.99]"
    >
      <Stage
        ratio="1/1"
        tint={meta.accent}
        imageUrl={item.imageUrl}
        alt=""
        icon={Icon}
        iconClass={cn(meta.ink, 'opacity-60')}
        muted={!item.canOrder}
        className="h-16 w-16 shrink-0 overflow-hidden rounded-xl"
      />

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-body truncate font-medium',
            item.canOrder ? 'text-ink' : 'text-ink-muted',
          )}
        >
          {item.name}
        </p>
        <p className="text-body-sm text-ink-muted truncate">{item.vendorName}</p>
        <p
          className={cn(
            'font-display text-display-md mt-0.5 font-bold tabular-nums',
            item.canOrder ? 'text-ink' : 'text-ink-faint',
          )}
        >
          {formatNaira(item.priceKobo)}
          {unit && <span className="text-body-sm text-ink-muted ml-1 font-medium">{unit}</span>}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!item.canOrder && (
          <Pill tone="muted" className="bg-cream-100 shadow-none">
            {item.isOutOfStock ? 'Sold out' : 'Closed'}
          </Pill>
        )}
        <ChevronRight className="text-ink-faint h-4 w-4" />
      </div>
    </Link>
  );
}
