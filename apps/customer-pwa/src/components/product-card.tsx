'use client';

import { Flame, Plus, Sparkles } from 'lucide-react';
import type { CatalogueItem } from '@/lib/catalogue/types';
import { CATEGORY_META, itemIcon, unitSuffix } from '@/lib/catalogue/presentation';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Stage } from '@/components/ui/stage';
import { Pill } from '@/components/ui/pill';
import { formatNaira } from '@/lib/format';
import { addItem, setQty as writeQty } from '@/lib/cart';
import { useCart } from '@/lib/use-cart';
import { cn } from '@/lib/cn';

/**
 * One thing you can buy, as one cell of the grid.
 *
 * The add button — and the stepper it turns into — sits on the stage, not in
 * the text block. At 154px a price and a stepper cannot share a row; the first
 * mock overflowed the cell. On the stage there is room, and the text block
 * stays price + name.
 *
 * The cart rules are the ones the row variant had before it: `item.canOrder` is decided in
 * the database and never re-derived here; the stepper writes straight to the
 * cart store so a customer who taps + and wanders off still has the item; the
 * price shown is display only and the charge comes from the server at checkout.
 */
export function ProductCard({ item }: { item: CatalogueItem }) {
  const cart = useCart(item.vendorId);
  const qty = cart?.lines.find((l) => l.menuItemId === item.id)?.qty ?? 0;
  const Icon = itemIcon(item);
  const unit = unitSuffix(item.name, item.unit);
  const meta = CATEGORY_META[item.vendorCategory];

  const lowStock =
    item.kind === 'inventory' && !item.isOutOfStock && item.stockQty != null && item.stockQty <= 5;

  function setQty(next: number) {
    if (next <= 0) writeQty(item.vendorId, item.id, 0);
    else if (qty === 0) addItem(item.vendorId, item.id, next);
    else writeQty(item.vendorId, item.id, next);
  }

  return (
    <div className="border-ink/5 overflow-hidden rounded-2xl border bg-white">
      <Stage
        ratio="1/1"
        tint={meta.accent}
        imageUrl={item.imageUrl}
        alt={item.name}
        icon={Icon}
        iconClass={cn(meta.ink, 'opacity-60')}
        muted={!item.canOrder}
      >
        {/* At most two pills: popular first, then whichever of new/spicy applies. */}
        <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
          {item.isPopular && (
            <Pill>
              <Sparkles className="h-3 w-3 text-orange-500" />
              Popular
            </Pill>
          )}
          {item.isNew ? (
            <Pill>New</Pill>
          ) : item.isSpicy ? (
            <Pill>
              <Flame className="h-3 w-3 text-red-500" />
              Spicy
            </Pill>
          ) : null}
        </div>

        <div className="absolute bottom-2 right-2">
          {item.canOrder ? (
            qty === 0 ? (
              <button
                type="button"
                onClick={() => setQty(1)}
                aria-label={`Add ${item.name}`}
                className="border-ink/5 shadow-soft grid h-9 w-9 place-items-center rounded-xl border bg-white text-orange-600 transition active:scale-95"
              >
                <Plus className="h-[18px] w-[18px]" strokeWidth={2.5} />
              </button>
            ) : (
              <QuantityStepper value={qty} onChange={setQty} size="sm" />
            )
          ) : (
            <Pill tone="muted">
              {item.isOutOfStock ? 'Sold out' : !item.vendorIsOpen ? 'Closed' : 'Unavailable'}
            </Pill>
          )}
        </div>
      </Stage>

      <div className="p-3">
        <p
          className={cn(
            'font-display text-display-md font-bold tabular-nums',
            item.canOrder ? 'text-ink' : 'text-ink-faint',
          )}
        >
          {formatNaira(item.priceKobo)}
        </p>
        <p
          className={cn(
            'text-body-sm mt-0.5 line-clamp-2 font-medium leading-snug',
            item.canOrder ? 'text-ink' : 'text-ink-muted',
          )}
        >
          {item.name}
          {unit && <span className="text-ink-muted font-normal"> · {unit}</span>}
        </p>
        {lowStock && (
          <p className="text-caption mt-1 font-semibold text-amber-700">
            Only {item.stockQty} left
          </p>
        )}
      </div>
    </div>
  );
}
