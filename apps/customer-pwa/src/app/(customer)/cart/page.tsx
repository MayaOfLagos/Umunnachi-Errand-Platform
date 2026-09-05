'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Info, Trash2 } from 'lucide-react';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Button } from '@/components/ui/button';
import { formatNaira } from '@/lib/format';
import { getVendor } from '@/data/vendors';
import { menuById } from '@/data/menu';

interface LineItem {
  menuId: string;
  qty: number;
}

const initialLines: LineItem[] = [
  { menuId: 'mn-1', qty: 2 },
  { menuId: 'mn-5', qty: 1 },
  { menuId: 'mn-4', qty: 1 },
];

export default function CartPage() {
  const [lines, setLines] = useState(initialLines);
  const [note, setNote] = useState('');
  const vendor = getVendor('mama-ngozi')!;
  const items = lines
    .map((l) => ({ ...l, item: menuById(l.menuId)! }))
    .filter((l) => l.item);

  const subtotal = items.reduce((s, l) => s + l.item.priceKobo * l.qty, 0);
  const deliveryFee = vendor.deliveryFeeKobo;
  const service = 20000;
  const total = subtotal + deliveryFee + service;

  function setQty(menuId: string, qty: number) {
    setLines((prev) =>
      qty <= 0
        ? prev.filter((l) => l.menuId !== menuId)
        : prev.map((l) => (l.menuId === menuId ? { ...l, qty } : l)),
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16 text-center md:px-8">
        <div className="mb-4 text-6xl">🛒</div>
        <h1 className="font-display text-2xl font-bold text-ink">Your cart is empty</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Browse vendors and start adding items.
        </p>
        <Link href="/" className="mt-6 inline-flex">
          <Button>Browse vendors</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-5 pb-32 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href={`/vendor/${vendor.id}`}
          className="grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow-soft md:hidden"
          aria-label="Back"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Your cart
          </p>
          <h1 className="font-display text-2xl font-bold text-ink md:text-3xl">
            {vendor.name}
          </h1>
        </div>
      </div>

      <div className="space-y-3">
        {items.map(({ item, qty, menuId }) => (
          <div
            key={menuId}
            className="flex items-start gap-3 rounded-xl2 bg-white p-3 shadow-soft md:p-4"
          >
            <div
              className={`grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-3xl ${item.bgGradient}`}
            >
              {item.emoji}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-sm font-bold text-ink">{item.name}</h3>
              <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted">
                {item.description}
              </p>
              <p className="mt-1 text-sm font-bold text-ink">
                {formatNaira(item.priceKobo * qty)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <QuantityStepper value={qty} onChange={(v) => setQty(menuId, v)} size="sm" />
              <button
                onClick={() => setQty(menuId, 0)}
                className="grid h-7 w-7 place-items-center rounded-full text-ink-muted hover:bg-red-50 hover:text-red-600"
                aria-label="Remove"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-xl2 bg-white p-4 shadow-soft">
        <label className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Note for the vendor
        </label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="No pepper for the jollof please. Extra plantain if possible."
          rows={2}
          className="mt-2 w-full resize-none rounded-xl bg-cream-100 p-3 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-orange-500/20"
        />
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-xl bg-orange-50 p-3 text-orange-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="text-xs">
          Delivery fee depends on distance and time of day. Final fee is calculated at
          checkout.
        </p>
      </div>

      <div className="mt-6 space-y-2 rounded-xl2 bg-white p-4 shadow-soft">
        <Row label="Subtotal" value={formatNaira(subtotal)} />
        <Row label="Delivery" value={formatNaira(deliveryFee)} />
        <Row label="Service fee" value={formatNaira(service)} />
        <div className="my-2 h-px bg-ink/5" />
        <Row label="Total" value={formatNaira(total)} strong />
      </div>

      {/* Sticky bottom bar on mobile */}
      <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-lg px-5 md:hidden">
        <Link
          href="/checkout"
          className="flex items-center justify-between gap-4 rounded-2xl bg-orange-500 px-4 py-3.5 text-white shadow-glow"
        >
          <span className="text-sm font-semibold">Proceed to checkout</span>
          <span className="font-display text-base font-bold">{formatNaira(total)}</span>
        </Link>
      </div>

      {/* Desktop bottom action */}
      <div className="mt-6 hidden md:flex">
        <Link href="/checkout" className="ml-auto">
          <Button size="lg">Checkout · {formatNaira(total)}</Button>
        </Link>
      </div>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className={strong ? 'font-display text-base font-bold text-ink' : 'text-ink-muted'}>
        {label}
      </span>
      <span
        className={strong ? 'font-display text-lg font-bold text-ink' : 'font-semibold text-ink'}
      >
        {value}
      </span>
    </div>
  );
}
