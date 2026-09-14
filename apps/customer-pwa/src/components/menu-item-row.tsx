'use client';

import { Flame, Plus, Sparkles } from 'lucide-react';
import type { CatalogueItem } from '@/lib/catalogue/types';
import { CATEGORY_META, itemIcon, unitLabel } from '@/lib/catalogue/presentation';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { formatNaira } from '@/lib/format';
import { addItem, setQty as writeQty } from '@/lib/cart';
import { useCart } from '@/lib/use-cart';
import { cn } from '@/lib/cn';

interface MenuItemRowProps {
  item: CatalogueItem;
}

/**
 * One line of a stall's menu or shelf.
 *
 * `item.canOrder` is the only thing that decides whether this can go in a cart,
 * and it is computed in the database (`customer_catalogue_items`) from the
 * stall being open, the item being switched on, and — for a shop's shelf — the
 * stock count. It is never re-derived here, so the page, the search results and
 * the cart cannot disagree about it.
 *
 * The stepper writes straight to the cart in localStorage rather than to local
 * React state, so a customer who taps + and then navigates away still has the
 * item when they come back. `useCart` is the read side of the same store, which
 * is what keeps this row, the floating cart bar and a second tab in agreement.
 *
 * Nothing about the price is written. The cart holds the item id and the
 * quantity; `formatNaira(item.priceKobo)` here is display only, and the number
 * that is charged comes from the server at checkout.
 */
export function MenuItemRow({ item }: MenuItemRowProps) {
  const cart = useCart(item.vendorId);
  const qty = cart?.lines.find((l) => l.menuItemId === item.id)?.qty ?? 0;
  const Icon = itemIcon(item);
  const unit = unitLabel(item.unit);

  function setQty(next: number) {
    if (next <= 0) writeQty(item.vendorId, item.id, 0);
    else if (qty === 0) addItem(item.vendorId, item.id, next);
    else writeQty(item.vendorId, item.id, next);
  }

  return (
    <div
      className={cn(
        'border-ink/5 flex items-center gap-4 rounded-2xl border bg-white p-3 transition md:p-4',
        !item.canOrder && 'opacity-60',
      )}
    >
      <div
        className={cn(
          'grid h-20 w-20 shrink-0 place-items-center rounded-xl md:h-24 md:w-24',
          CATEGORY_META[item.vendorCategory].accent,
          CATEGORY_META[item.vendorCategory].ink,
        )}
      >
        <Icon className="h-8 w-8 opacity-70 md:h-9 md:w-9" strokeWidth={1.75} />
      </div>

      <div className="min-w-0 flex-1">
        <h3 className="font-display text-display-sm text-ink font-semibold">{item.name}</h3>
        {item.description && (
          <p className="text-body-sm text-ink-muted mt-0.5 line-clamp-2">{item.description}</p>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {item.isPopular && (
            <span className="text-caption inline-flex items-center gap-0.5 rounded-full bg-orange-50 px-2 py-0.5 font-bold text-orange-700">
              <Sparkles className="h-3 w-3" /> Popular
            </span>
          )}
          {item.isSpicy && (
            <span className="text-caption inline-flex items-center gap-0.5 rounded-full bg-red-50 px-2 py-0.5 font-bold text-red-700">
              <Flame className="h-3 w-3" /> Spicy
            </span>
          )}
          {item.isNew && (
            <span className="text-caption inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
              New
            </span>
          )}
          {item.kind === 'inventory' &&
            !item.isOutOfStock &&
            item.stockQty != null &&
            item.stockQty <= 5 && (
              <span className="text-caption inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-700">
                Only {item.stockQty} left
              </span>
            )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="font-display text-display-md text-ink font-bold tabular-nums">
            {formatNaira(item.priceKobo)}
            {unit && <span className="text-ink-muted ml-1 text-xs font-semibold">{unit}</span>}
          </span>

          {item.canOrder ? (
            qty === 0 ? (
              <button
                type="button"
                onClick={() => setQty(1)}
                className="border-ink/5 shadow-soft grid h-10 w-10 place-items-center rounded-xl border bg-white text-orange-600 transition active:scale-95"
                aria-label={`Add ${item.name}`}
              >
                <Plus className="h-5 w-5" />
              </button>
            ) : (
              <QuantityStepper value={qty} onChange={setQty} size="sm" />
            )
          ) : (
            <span className="eyebrow text-ink-faint">
              {item.isOutOfStock ? 'Sold out' : !item.vendorIsOpen ? 'Closed' : 'Unavailable'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
