'use client';

/**
 * The cart.
 *
 * Three things are load-bearing and none is obvious from the layout, which is
 * unchanged from the approved design:
 *
 * 1. **The cart comes from localStorage and can come back empty.** A private
 *    window, cleared site data, a different phone. So the empty state is the
 *    normal state, not the sad path — and there is a `ready` flag, because
 *    "empty" and "not asked yet" look identical and rendering the empty state
 *    during the first paint would flash it at every customer who has a cart.
 *
 * 2. **Every total comes from the server.** localStorage holds
 *    `{ menuItemId, qty, note }` and no price at all, and the money on this page
 *    is whatever `customer_price_cart` returns — the same code path
 *    `place_order` is about to charge through. Nothing here adds prices up in
 *    TypeScript. That is what makes the cart total and the order total the same
 *    number by construction rather than by coincidence, and it is why
 *    `below_minimum_basket` and `item_not_available` appear here instead of at
 *    the Pay button.
 *
 * 3. **No address means no total, not a guessed one.** Pricing a delivery needs
 *    a dropoff — distance, surge, market day. Until the customer has an address,
 *    this page shows the items and asks for one. The fixture it replaced faked
 *    it with a hardcoded service fee, which is how a customer learns one number
 *    here and meets another at checkout and stops believing both.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronLeft,
  Info,
  MapPin,
  ShoppingBag,
  Store,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/drawer';
import { AddressForm, type AddressFormValue } from '@/components/address/address-form';
import { toast } from '@/components/ui/toast';
import { formatNaira } from '@/lib/format';
import { reconcile, setNoteForVendor, setQty, type Cart, type CartLine } from '@/lib/cart';
import { useAllCarts, useCartReady } from '@/lib/use-cart';
import { useAddresses } from '@/lib/use-addresses';
import { useCartPrice, type CartPriceState } from '@/lib/cart-pricing';
import { addAddress } from '@/app/(customer)/_lib/address-actions';
import { cn } from '@/lib/cn';

interface MenuRow {
  id: string;
  name: string;
  description: string | null;
  price_kobo: number;
}

interface VendorRow {
  id: string;
  name: string;
  slug: string;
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
        <VendorSwitcher
          carts={carts}
          activeId={active.vendorId}
          onPick={(id) => router.replace(`/cart?vendor=${id}`)}
        />
      )}
      <VendorCart key={active.vendorId} cart={active} />
    </>
  );
}

/* -------------------------------------------------------------------------- */

function VendorCart({ cart }: { cart: Cart }) {
  const [vendor, setVendor] = useState<VendorRow | null>(null);
  const [menu, setMenu] = useState<Map<string, MenuRow> | null>(null);
  const [dropped, setDropped] = useState(0);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState(cart.noteForVendor ?? '');
  const [addingAddress, setAddingAddress] = useState(false);

  const { addresses, villages, loading: addressesLoading, setAddresses } = useAddresses();
  const defaultAddress = addresses.find((a) => a.is_default) ?? addresses[0] ?? null;
  const priceState = useCartPrice(cart, defaultAddress?.id ?? null);

  const ids = useMemo(() => cart.lines.map((l) => l.menuItemId), [cart.lines]);
  const idsKey = ids.join(',');

  // The menu read is what renders the rows and what detects a line the database
  // no longer has. It is deliberately not what produces any total.
  useEffect(() => {
    let cancelled = false;
    const sb = createBrowserClient();
    const wanted = idsKey ? idsKey.split(',') : [];

    async function load() {
      setFailed(false);
      const [vendorRes, menuRes] = await Promise.all([
        sb.from('vendors').select('id, name, slug').eq('id', cart.vendorId).maybeSingle(),
        sb.from('menu_items').select('id, name, description, price_kobo').in('id', wanted),
      ]);
      if (cancelled) return;
      if (vendorRes.error || menuRes.error) {
        setFailed(true);
        return;
      }
      setVendor(vendorRes.data as VendorRow | null);
      const rows = (menuRes.data ?? []) as MenuRow[];
      setMenu(new Map(rows.map((r) => [r.id, r])));

      // `menu_items_public_read` returns only available items from open vendors,
      // so a sold-out item does not come back flagged — it does not come back.
      // Drop it here and say so, rather than letting the customer meet it as a
      // failure on the Place order button.
      const gone = reconcile(
        cart.vendorId,
        rows.map((r) => r.id),
      );
      if (gone.length > 0) setDropped(gone.length);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [cart.vendorId, idsKey]);

  const cartLines = cart.lines;
  const lines = useMemo(
    () =>
      cartLines
        .map((l) => ({ line: l, item: menu?.get(l.menuItemId) }))
        .filter((l): l is { line: CartLine; item: MenuRow } => Boolean(l.item)),
    [cartLines, menu],
  );

  async function handleAddAddress(value: AddressFormValue) {
    const result = await addAddress({
      label: value.label,
      line1: value.line1,
      line2: value.line2 || undefined,
      lng: value.lng,
      lat: value.lat,
      isDefault: true,
    });
    if (!result.ok) return result;
    setAddresses([result.data, ...addresses.map((a) => ({ ...a, is_default: false }))]);
    setAddingAddress(false);
    toast.success('Address saved', { description: 'Now Errand can work out your delivery.' });
    return { ok: true as const };
  }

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

  if (!menu) return <CartSkeleton />;

  const total = priceState.status === 'priced' ? priceState.price.total_kobo : null;
  const canCheckout = priceState.status === 'priced';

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
        <Notice>
          {dropped === 1 ? 'One item is' : `${dropped} items are`} no longer on this menu, so{' '}
          {dropped === 1 ? 'it has' : 'they have'} been taken out of your cart.
        </Notice>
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
                  {/* The unit price as the database has it. The line and order
                      totals are the server's, below. */}
                  <p className="mt-1 text-sm font-semibold text-ink-muted">
                    {formatNaira(item.price_kobo)} each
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

          <Summary
            state={priceState}
            address={defaultAddress}
            addressesLoading={addressesLoading}
            onAddAddress={() => setAddingAddress(true)}
          />

          <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-lg px-5 md:hidden">
            <CheckoutCta
              vendorId={cart.vendorId}
              total={total}
              ready={canCheckout}
              hasAddress={Boolean(defaultAddress)}
              onAddAddress={() => setAddingAddress(true)}
            />
          </div>

          <div className="mt-6 hidden md:flex">
            <div className="ml-auto">
              <CheckoutCta
                vendorId={cart.vendorId}
                total={total}
                ready={canCheckout}
                hasAddress={Boolean(defaultAddress)}
                onAddAddress={() => setAddingAddress(true)}
                desktop
              />
            </div>
          </div>
        </>
      )}

      <Drawer
        open={addingAddress}
        onOpenChange={setAddingAddress}
        title="Where should the rider bring it?"
        description="A landmark and a point on the map — not a street number"
        fullHeight
      >
        <AddressForm
          villages={villages}
          forceDefault
          submitLabel="Save address"
          onSubmit={handleAddAddress}
          onCancel={() => setAddingAddress(false)}
        />
      </Drawer>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function Summary({
  state,
  address,
  addressesLoading,
  onAddAddress,
}: {
  state: CartPriceState;
  address: { label: string; line1: string } | null;
  addressesLoading: boolean;
  onAddAddress: () => void;
}) {
  // No address: the honest answer is that the total is not knowable yet, plus
  // the one action that makes it knowable.
  if (!address) {
    return (
      <section className="mt-6 rounded-xl2 bg-white p-5 shadow-soft">
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-ink-muted">
          Your total
        </h2>
        {addressesLoading ? (
          <div className="mt-3 animate-pulse space-y-2">
            <div className="h-4 w-52 rounded bg-ink/5" />
            <div className="h-4 w-36 rounded bg-ink/5" />
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-ink-muted">
              Delivery depends on how far the rider is coming, so Errand needs to know where this
              is going before it can give you a total.
            </p>
            <Button
              className="mt-4 w-full md:w-auto"
              onClick={onAddAddress}
              leftIcon={<MapPin className="h-4 w-4" />}
            >
              Add a delivery address
            </Button>
          </>
        )}
      </section>
    );
  }

  if (state.status === 'rejected') {
    return (
      <section className="mt-6 rounded-xl2 bg-white p-5 shadow-soft">
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-ink-muted">
          Your total
        </h2>
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-orange-50 p-3 text-xs text-orange-800">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.message}</span>
        </p>
      </section>
    );
  }

  if (state.status !== 'priced') {
    return (
      <section className="mt-6 animate-pulse rounded-xl2 bg-white p-5 shadow-soft">
        <div className="h-3 w-24 rounded bg-ink/5" />
        <div className="mt-4 space-y-3">
          <div className="h-4 w-full rounded bg-ink/5" />
          <div className="h-4 w-full rounded bg-ink/5" />
          <div className="h-5 w-32 rounded bg-ink/10" />
        </div>
      </section>
    );
  }

  const p = state.price;
  return (
    <section className="mt-6 rounded-xl2 bg-white p-5 shadow-soft">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-ink-muted">
          Your total
        </h2>
        <span className="truncate text-xs text-ink-muted">to {address.label}</span>
      </div>
      <div className="space-y-2">
        <Row label="Items" value={formatNaira(p.subtotal_kobo)} />
        <Row
          label="Delivery"
          value={formatNaira(p.delivery_fee_kobo)}
          hint={
            p.distance_meters !== null
              ? `${(p.distance_meters / 1000).toFixed(1)} km to ${address.label}`
              : undefined
          }
        />
        <Row label="Service fee" value={formatNaira(p.service_fee_kobo)} />
        <div className="my-2 h-px bg-ink/5" />
        <Row label="Total" value={formatNaira(p.total_kobo)} strong />
      </div>
      <p className="mt-3 flex items-start gap-2 text-xs text-ink-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Errand works this out on the server, so it is exactly what you will be charged. It can
          move if the time of day or the market day changes before you pay.
        </span>
      </p>
    </section>
  );
}

function Row({
  label,
  value,
  hint,
  strong,
}: {
  label: string;
  value: string;
  hint?: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="min-w-0">
        <span className={strong ? 'font-display text-base font-bold text-ink' : 'text-ink-muted'}>
          {label}
        </span>
        {hint && <span className="block text-[11px] text-ink-faint">{hint}</span>}
      </span>
      <span
        className={
          strong
            ? 'font-display text-lg font-bold text-ink'
            : 'shrink-0 font-semibold text-ink'
        }
      >
        {value}
      </span>
    </div>
  );
}

function CheckoutCta({
  vendorId,
  total,
  ready,
  hasAddress,
  onAddAddress,
  desktop,
}: {
  vendorId: string;
  total: number | null;
  ready: boolean;
  hasAddress: boolean;
  onAddAddress: () => void;
  desktop?: boolean;
}) {
  if (!hasAddress) {
    return (
      <Button size="lg" className={desktop ? '' : 'w-full'} onClick={onAddAddress}>
        Add a delivery address
      </Button>
    );
  }
  if (!ready || total === null) {
    return (
      <Button size="lg" disabled className={desktop ? '' : 'w-full'}>
        Working out your total…
      </Button>
    );
  }
  if (desktop) {
    return (
      <Link href={`/checkout?vendor=${vendorId}`}>
        <Button size="lg">Checkout · {formatNaira(total)}</Button>
      </Link>
    );
  }
  return (
    <Link
      href={`/checkout?vendor=${vendorId}`}
      className="flex items-center justify-between gap-4 rounded-2xl bg-orange-500 px-4 py-3.5 text-white shadow-glow"
    >
      <span className="text-sm font-semibold">Proceed to checkout</span>
      <span className="font-display text-base font-bold">{formatNaira(total)}</span>
    </Link>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-4 flex items-start gap-2 rounded-xl bg-orange-50 p-3 text-xs text-orange-800">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Carts are keyed per vendor because an order belongs to one vendor —
 * `orders.vendor_id` is a single column and `order__validate_cart` refuses items
 * that belong to anyone else. A customer with two carts therefore chooses which
 * one they are checking out, rather than the app picking one silently or trying
 * to split an order that cannot be split.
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
        {carts.map((c) => {
          const units = c.lines.reduce((n, l) => n + l.qty, 0);
          return (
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
              {units} item{units === 1 ? '' : 's'}
            </button>
          );
        })}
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
          <div
            key={i}
            className="flex items-start gap-3 rounded-xl2 bg-white p-3 shadow-soft md:p-4"
          >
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
      <div className="mt-6 h-32 rounded-xl2 bg-white shadow-soft" />
    </div>
  );
}
