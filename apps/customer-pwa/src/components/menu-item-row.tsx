'use client';

import { Flame, Plus, Sparkles } from 'lucide-react';
import type { MenuItem } from '@/data/menu';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { formatNaira } from '@/lib/format';
import { addItem, setQty as writeQty } from '@/lib/cart';
import { useCart } from '@/lib/use-cart';
import { cn } from '@/lib/cn';

interface MenuItemRowProps {
  item: MenuItem;
}

/**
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

  function setQty(next: number) {
    if (next <= 0) writeQty(item.vendorId, item.id, 0);
    else if (qty === 0) addItem(item.vendorId, item.id, next);
    else writeQty(item.vendorId, item.id, next);
  }

  return (
    <div
      className={cn(
        'flex items-center gap-4 rounded-xl2 bg-white p-3 shadow-soft transition md:p-4',
        !item.available && 'opacity-60',
      )}
    >
      <div
        className={cn(
          'grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-4xl shadow-soft md:h-24 md:w-24',
          item.bgGradient,
        )}
      >
        {item.emoji}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h3 className="flex-1 font-display text-[15px] font-bold text-ink leading-snug">
            {item.name}
          </h3>
        </div>
        <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
          {item.description}
        </p>

        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {item.isPopular && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700">
              <Sparkles className="h-3 w-3" /> Popular
            </span>
          )}
          {item.isSpicy && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
              <Flame className="h-3 w-3" /> Spicy
            </span>
          )}
          {item.isNew && (
            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              New
            </span>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="font-display text-base font-bold text-ink">
            {formatNaira(item.priceKobo)}
          </span>
          {item.available ? (
            qty === 0 ? (
              <button
                type="button"
                onClick={() => setQty(1)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-orange-500 text-white shadow-glow transition active:scale-95 hover:bg-orange-600"
                aria-label={`Add ${item.name}`}
              >
                <Plus className="h-5 w-5" />
              </button>
            ) : (
              <QuantityStepper value={qty} onChange={setQty} size="sm" />
            )
          ) : (
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
              Out of stock
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
