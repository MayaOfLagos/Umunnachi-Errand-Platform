'use client';

/**
 * The cart.
 *
 * Three things are load-bearing here and none of them is obvious from the
 * layout, which is unchanged from the approved design:
 *
 * 1. **The cart comes from localStorage and can come back empty.** A private
 *    window, cleared site data, a different phone. So the empty state is the
 *    normal state, not the sad path — and there is a `ready` flag, because
 *    "empty" and "not asked yet" look identical and showing the empty state
 *    during the first paint would flash it at every customer who has a cart.
 *
 * 2. **Prices come from the database, never from the cart.** localStorage holds
 *    `{ menuItemId, qty }` and nothing else. Names, prices and availability are
 *    read fresh on every visit, so a cart left open overnight while the vendor
 *    raises a price shows today's number — and the number that is actually
 *    charged is the one `place_order` gets from `quote_order_pricing` at
 *    checkout, which this page never tries to guess.
 *
 * 3. **Delivery and the service fee are not shown as numbers.** They depend on
 *    the distance to an address this page does not know, the time of day, and
 *    the surge and market-day multipliers. Showing a plausible-looking
 *    invention here and a different total at checkout is how a customer stops
 *    trusting the app.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Info, ShoppingBag, Store, Trash2, TriangleAlert } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Button } from '@/components/ui/button';
import { formatNaira } from '@/lib/format';
import { reconcile, setNoteForVendor, setQty, type Cart, type CartLine } from '@/lib/cart';
import { useAllCarts, useCartReady } from '@/lib/use-cart';
import { cn } from '@/lib/cn';

interface MenuItemRow {
  id: string;
  name: string;
  description: string | null;
  price_kobo: number;
  is_available: boolean;
}

interface VendorRow {
  id: string;
  name: string;
  slug: string;
  min_order_kobo: number;
}

export function CartView() {
  const carts = useAllCarts();
  const ready = useCartReady();
  const router = useRouter();
  const params = useSearchParams();
  const requestedVendor = params.get('vendor');

  const active = useMemo<Cart | null>(() => {
    if (carts.length === 0) return null;
    if (requestedVendor) return carts.find((c) => c.vendorId === requestedVendor) ?? carts[0]!;
    return carts[0]!;
  }, [carts, requestedVendor]);

  if (!ready) return <CartSkeleton />;
  if (!active) return <EmptyCart />;

  return (
    <>
      {carts.length > 1 && (
        <VendorSwitcher carts={carts} activeId={active.vendorId} onPick={(id) => router.replace(`/cart?vendor=${id}`)} />
      )}
      <VendorCart key={active.vendorId} cart={active} />
    </>
  );
}

/* -------------------------------------------------------------------------- */

function VendorCart({ cart }: { cart: Cart }) {
  const [vendor, setVendor] = useState<VendorRow | null>(null);
  const [items, setItems] = useState<Map<string, MenuItemRow> | null>(null);
  const [dropped, setDropped] = useState<number>(0);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState(cart.noteForVendor ?? '');

  const ids = useMemo(() => cart.lines.map((l) => l.menuItemId), [cart.lines]);
  const idsKey = ids.join(',');

  useEffect(() => {
    let cancelled = false;
    const sb = createBrowserClient();

    async function load() {
      setFailed(false);
      const [vendorRes, itemsRes] = await Promise.all([
        sb.from('vendors').select('id, name, slug, min_order_kobo').eq('id', cart.vendorId).maybeSingle(),
        sb
          .from('menu_items')
          .select('id, name, description, price_kobo, is_available')
          .in('id', ids),
      ]);
      if (cancelled) return;

      if (vendorRes.error || itemsRes.error) {
        setFailed(true);
        return;
      }
      setVendor(vendorRes.data as VendorRow | null);
      const rows = (itemsRes.data ?? []) as MenuItemRow[];
      setItems(new Map(rows.map((r) => [r.id, r])));

      // An item pulled from the menu overnight is still a line in localStorage.
      // Drop it here and say so, rather than letting the customer meet it as
      // "something went wrong" on the Place order button — `order__validate_cart`
      // would refuse the whole order for it.
      const gone = reconcile(cart.vendorId, rows.map((r) => r.id));
      if (gone.length > 0) setDropped(gone.length);
    }

    void load();
    return () => {
      cancelled = true;
    };
    // `idsKey` rather than `ids`: a new array every render would reload forever.
  }, [cart.vendorId, idsKey, ids]);

  const cartLines = cart.lines;
  const lines = useMemo(
    () =>
      cartLines
        .map((l) => ({ line: l, item: items?.get(l.menuItemId) }))
        .filter((l): l is { line: CartLine; item: MenuItemRow } => Boolean(l.item)),
    [cartLines, items],
  );

  const subtotal = lines.reduce((sum, l) => sum + l.item.price_kobo * l.line.qty, 0);
  const belowMinimum = vendor ? subtotal < vendor.min_order_kobo : false;

  if (failed) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16 text-center md:px-8">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-orange-50 text-orange-500">
          <TriangleAlert className="h-6 w-6" />
        </span>
        <h1 className="mt-4 font-display text-xl font-bold text-ink">Could not load your cart</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Your items are safe on this phone. Check your connection and try again.
        </p>
      </div>
    );
  }

  if (!items) return <CartSkeleton />;

  return (
    <div className="mx-auto max-w-3xl px-5 pb-32 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href={vendor ? `/vendor/${vendor.slug}` : '/'}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-ink shadow-soft md:hidden"
          aria-label="Back"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Your cart</p>
          <h1 className="truncate font-display text-2xl font-bold text-ink md:text-3xl">
            {vendor?.name ?? 'This vendor'}
          </h1>
        </div>
      </div>

      {dropped > 0 && (
        <p className="mb-4 flex items-start gap-2 rounded-xl bg-orange-50 p-3 text-xs text-orange-800">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {dropped === 1 ? 'One item is' : `${dropped} items are`} no longer on this menu, so{' '}
            {dropped === 1 ? 'it has' : 'they have'} been taken out of your cart.
          </span>
        </p>
      )}

      {lines.length === 0 ? (
        <EmptyCart inline />
      ) : (
        <>
          <div className="space-y-3">
            {lines.map(({ line, item }) => (
              <div
                key={item.id}
                className="flex items-start gap-3 rounded-xl2 bg-white p-3 shadow-soft md:p-4"
              >
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-orange-100 to-orange-200 text-orange-600">
                  <ShoppingBag className="h-6 w-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-sm font-bold text-ink">{item.name}</h3>
                  {item.description && (
                    <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted">{item.description}</p>
                  )}
                  <p className="mt-1 text-sm font-bold text-ink">
                    {formatNaira(item.price_kobo * line.qty)}
                  </p>
                  {line.note && <p className="mt-0.5 text-xs italic text-ink-muted">{line.note}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <QuantityStepper
                    value={line.qty}
                    onChange={(v) => setQty(cart.vendorId, item.id, v)}
                    size="sm"
                  />
                  <button
                    type="button"
                    onClick={() => setQty(cart.vendorId, item.id, 0)}
                    className="grid h-7 w-7 place-items-center rounded-full text-ink-muted transition hover:bg-red-50 hover:text-red-600"
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-xl2 bg-white p-4 shadow-soft">
            <label
              htmlFor="cart-note"
              className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
            >
              Note for the vendor
            </label>
            <textarea
              id="cart-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => setNoteForVendor(cart.vendorId, note)}
              placeholder="No pepper for the jollof please. Extra plantain if possible."
              rows={2}
              maxLength={500}
              className="mt-2 w-full resize-none rounded-xl bg-cream-100 p-3 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-orange-500/20"
            />
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-xl bg-orange-50 p-3 text-orange-800">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="text-xs">
              Delivery and the service fee depend on how far the rider is coming and the time of
              day, so Errand works them out at checkout once you have picked an address.
            </p>
          </div>

          <div className="mt-6 space-y-2 rounded-xl2 bg-white p-4 shadow-soft">
            <div className="flex items-center justify-between text-sm">
              <span className="font-display text-base font-bold text-ink">Items</span>
              <span className="font-display text-lg font-bold text-ink">
                {formatNaira(subtotal)}
              </span>
            </div>
            <p className="text-xs text-ink-muted">Delivery and service fee added at checkout</p>
          </div>

          {belowMinimum && vendor && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-orange-50 p-3 text-xs text-orange-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {vendor.name} takes orders from {formatNaira(vendor.min_order_kobo)}. Add{' '}
                {formatNaira(vendor.min_order_kobo - subtotal)} more to check out.
              </span>
            </p>
          )}

          <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-lg px-5 md:hidden">
            <CheckoutLink vendorId={cart.vendorId} subtotal={subtotal} disabled={belowMinimum} />
          </div>

          <div className="mt-6 hidden md:flex">
            <div className="ml-auto">
              <CheckoutLink vendorId={cart.vendorId} subtotal={subtotal} disabled={belowMinimum} desktop />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function CheckoutLink({
  vendorId,
  subtotal,
  disabled,
  desktop,
}: {
  vendorId: string;
  subtotal: number;
  disabled?: boolean;
  desktop?: boolean;
}) {
  if (disabled) {
    return (
      <Button size="lg" disabled className={desktop ? '' : 'w-full'}>
        Minimum order not reached
      </Button>
    );
  }
  if (desktop) {
    return (
      <Link href={`/checkout?vendor=${vendorId}`}>
        <Button size="lg">Checkout · {formatNaira(subtotal)}</Button>
      </Link>
    );
  }
  return (
    <Link
      href={`/checkout?vendor=${vendorId}`}
      className="flex items-center justify-between gap-4 rounded-2xl bg-orange-500 px-4 py-3.5 text-white shadow-glow"
    >
      <span className="text-sm font-semibold">Proceed to checkout</span>
      <span className="font-display text-base font-bold">{formatNaira(subtotal)}</span>
    </Link>
  );
}

/**
 * Carts are keyed per vendor because an order belongs to one vendor —
 * `orders.vendor_id` is a single column. A customer with two carts therefore
 * gets to choose which one they are checking out, rather than having the app
 * silently pick one or try to split an order that cannot be split.
 */
function VendorSwitcher({
  carts,
  activeId,
  onPick,
}: {
  carts: Cart[];
  activeId: string;
  onPick: (vendorId: string) => void;
}) {
  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
        You have {carts.length} carts
      </p>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {carts.map((c) => (
          <button
            key={c.vendorId}
            type="button"
            onClick={() => onPick(c.vendorId)}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition',
              c.vendorId === activeId
                ? 'bg-orange-500 text-white shadow-glow'
                : 'bg-white text-ink-soft shadow-soft hover:bg-cream-100',
            )}
          >
            <Store className="h-3.5 w-3.5" />
            {c.lines.reduce((n, l) => n + l.qty, 0)} item
            {c.lines.reduce((n, l) => n + l.qty, 0) === 1 ? '' : 's'}
            {c.vendorId === activeId ? null : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function EmptyCart({ inline }: { inline?: boolean }) {
  return (
    <div className={cn('mx-auto max-w-2xl px-5 text-center md:px-8', inline ? 'py-10' : 'py-16')}>
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-orange-50 text-orange-500">
        <ShoppingBag className="h-7 w-7" />
      </span>
      <h1 className="mt-4 font-display text-2xl font-bold text-ink">Your cart is empty</h1>
      <p className="mx-auto mt-2 max-w-xs text-sm text-ink-muted">
        Browse vendors in Umunnachi and add what you need. Your cart stays on this phone.
      </p>
      <Link href="/" className="mt-6 inline-flex">
        <Button>Browse vendors</Button>
      </Link>
    </div>
  );
}

export function CartSkeleton() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse px-5 pb-32 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-ink/5 md:hidden" />
        <div>
          <div className="h-3 w-16 rounded bg-ink/5" />
          <div className="mt-2 h-7 w-44 rounded bg-ink/10" />
        </div>
      </div>
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-start gap-3 rounded-xl2 bg-white p-3 shadow-soft md:p-4">
            <div className="h-16 w-16 shrink-0 rounded-2xl bg-orange-50" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-32 rounded bg-ink/10" />
              <div className="h-3 w-48 rounded bg-ink/5" />
              <div className="h-4 w-20 rounded bg-ink/10" />
            </div>
            <div className="h-8 w-24 shrink-0 rounded-xl bg-cream-100" />
          </div>
        ))}
      </div>
      <div className="mt-6 h-24 rounded-xl2 bg-white shadow-soft" />
      <div className="mt-4 h-14 rounded-xl bg-orange-50" />
      <div className="mt-6 h-20 rounded-xl2 bg-white shadow-soft" />
    </div>
  );
}
