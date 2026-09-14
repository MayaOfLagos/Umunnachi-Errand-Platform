import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight } from 'lucide-react';
import type { CatalogueCategory } from '@/lib/catalogue/types';
import { CATEGORY_META } from '@/lib/catalogue/presentation';
import { cn } from '@/lib/cn';

interface CategoryTileProps {
  category: CatalogueCategory;
  variant?: 'grid' | 'row';
}

/**
 * A way into the shop: Food, Groceries, Pharmacy, Gas & home.
 *
 * Fixed height, four to a row. The first version was `aspect-square` at three
 * columns, which at 360px cut "Groceries" and "Pharmacy" mid-word; a tile that
 * is 84px tall whatever its width never clips a label.
 */
export function CategoryTile({ category, variant = 'grid' }: CategoryTileProps) {
  const meta = CATEGORY_META[category.slug];
  const Icon = meta.icon;
  const href = (category.slug === 'errand' ? '/errand/new' : `/category/${category.slug}`) as Route;

  const count =
    category.slug === 'errand'
      ? 'Any shop, any street'
      : `${category.vendorCount} ${category.vendorCount === 1 ? 'stall' : 'stalls'}`;

  if (variant === 'row') {
    return (
      <Link
        href={href}
        className="border-ink/5 flex items-center gap-3 rounded-2xl border bg-white p-3 transition active:scale-[0.99]"
      >
        <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl', meta.accent)}>
          <Icon className={cn('h-5 w-5', meta.ink)} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body-sm text-ink font-bold">{category.title}</p>
          <p className="text-caption text-ink-muted truncate">{count}</p>
        </div>
        <ChevronRight className="text-ink-faint h-4 w-4" />
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className={cn(
        'flex h-[84px] flex-col justify-between rounded-2xl px-2 py-3 transition active:scale-[0.97] sm:px-3',
        meta.accent,
      )}
    >
      <Icon className={cn('h-[22px] w-[22px]', meta.ink)} strokeWidth={2} />
      {/* Four tiles share the gutter, so at 360px a tile is 72px and its text
          box was 48px — "Groceries" needs 61px and "Pharmacy" 63px, and both
          spilled out of the tint onto the tile beside them (worst at 768,
          where the sidebar made a tile 52px). The label is `caption` on a
          phone and `body-sm` from `sm`, the side padding is 8px, and the
          caption token's 0.02em tracking comes off — it is worth 1.8px over
          "Pharmacy", which was the whole difference between one line and two.
          `overflow-wrap` keeps the one width where nine letters still do not
          fit — 320px — inside its own tile instead of on its neighbour's. */}
      <span className="text-caption text-ink sm:text-body-sm font-bold leading-tight tracking-normal [overflow-wrap:anywhere]">
        {category.title}
      </span>
    </Link>
  );
}
