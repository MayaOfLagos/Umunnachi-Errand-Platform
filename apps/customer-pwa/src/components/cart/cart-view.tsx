'use client';

/**
 * The cart.
 *
 * Three things are load-bearing and none is obvious from the layout:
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
 *    TypeScript, and that includes the per-line totals: a row shows the server's
 *    `line_total_kobo` or nothing, never `qty × price` worked out in the browser.
 *    That is what makes the cart total and the order total the same number by
 *    construction rather than by coincidence, and it is why
 *    `below_minimum_basket` and `item_not_available` appear here instead of at
 *    the Pay button.
 *
 * 3. **No address means no total, not a guessed one.** Pricing a delivery needs
 *    a dropoff — distance, surge, market day. Until the customer has an address,
 *    this page shows the items and asks for one. The fixture it replaced faked
 *    it with a hardcoded service fee, which is how a customer learns one number
 *    here and meets another at checkout and stops believing both.
 *
 * The surface is the rebuild's system (docs/customer-build/01-DESIGN.md): white
 * on cream with a hairline, sections that are a heading and their content rather
 * than a stack of cards, and exactly one orange thing — the button that takes
 * you to checkout.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  Info,
  MapPin,
  ShoppingBag,
  Store,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { IconTile } from '@/components/ui/icon-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/drawer';
import { ErrandCard } from '@/components/errand-card';
import { AddressForm, type AddressFormValue } from '@/components/address/address-form';
import { toast } from '@/components/ui/toast';
import { formatDistance, formatNaira } from '@/lib/format';
import { itemIcon } from '@/lib/catalogue/presentation';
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

/**
 * The row's glyph, from the item's own name.
 *
 * This page reads `menu_items` for id, name, description and price — it has no
 * `section` and no vendor category, so `itemIcon`'s two later fallbacks cannot
 * be reached from here and `kind: 'menu'` short-circuits to a fork and knife.
 * Adding those columns would be a change to the data layer, which this build
 * does not make; see docs/customer-build/05-FINDINGS.md.
 */
function rowIcon(name: string) {
  return itemIcon({ kind: 'menu', name, section: '', vendorCategory: 'food' });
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
    <VendorCart
      key={active.vendorId}
      cart={active}
      carts={carts}
      onPick={(id) => router.replace(`/cart?vendor=${id}`)}
    />
  );
}

/* -------------------------------------------------------------------------- */

function VendorCart({
  cart,
  carts,
  onPick,
}: {
  cart: Cart;
  carts: Cart[];
  onPick: (vendorId: string) => void;
}) {
  const [stalls, setStalls] = useState<Map<string, VendorRow> | null>(null);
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
  // Every stall the customer holds a cart with, not just the open one. It is the
  // same `vendors` read either way, and it is what lets the switcher say which
  // stall each chip belongs to instead of offering two chips reading "3 items".
  const stallIdsKey = useMemo(
    () => [...new Set(carts.map((c) => c.vendorId))].sort().join(','),
    [carts],
  );

  // The menu read is what renders the rows and what detects a line the database
  // no longer has. It is deliberately not what produces any total.
  useEffect(() => {
    let cancelled = false;
    const sb = createBrowserClient();
    const wanted = idsKey ? idsKey.split(',') : [];

    async function load() {
      setFailed(false);
      const [vendorRes, menuRes] = await Promise.all([
        sb.from('vendors').select('id, name, slug').in('id', stallIdsKey.split(',')),
        sb.from('menu_items').select('id, name, description, price_kobo').in('id', wanted),
      ]);
      if (cancelled) return;
      if (vendorRes.error || menuRes.error) {
        setFailed(true);
        return;
      }
      setStalls(new Map(((vendorRes.data ?? []) as VendorRow[]).map((v) => [v.id, v])));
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
  }, [cart.vendorId, idsKey, stallIdsKey]);

  const vendor = stalls?.get(cart.vendorId) ?? null;

  const cartLines = cart.lines;
  const lines = useMemo(
    () =>
      cartLines
        .map((l) => ({ line: l, item: menu?.get(l.menuItemId) }))
        .filter((l): l is { line: CartLine; item: MenuRow } => Boolean(l.item)),
    [cartLines, menu],
  );

  // The server's own per-line money, keyed by item. Absent until there is an
  // address to price against, and absent is what a row shows then — see the
  // note at the top of this file.
  const priced = priceState.status === 'priced' ? priceState.price : null;
  const lineTotals = useMemo(
    () => new Map((priced?.lines ?? []).map((l) => [l.menu_item_id, l.line_total_kobo])),
    [priced],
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
        <IconTile
          icon={TriangleAlert}
          size="lg"
          tint="bg-orange-50"
          iconClass="text-orange-600"
          className="mx-auto"
        />
        <h1 className="font-display text-display-lg text-ink mt-4 font-bold">
          Could not load your cart
        </h1>
        <p className="text-body text-ink-muted mt-2">
          Your items are safe on this phone. Check your connection and try again.
        </p>
      </div>
    );
  }

  if (!menu) return <CartSkeleton />;

  const total = priced ? priced.total_kobo : null;
  const canCheckout = priceState.status === 'priced';

  return (
    <div className="mx-auto max-w-3xl px-5 pb-28 pt-4 md:px-8 md:pb-0 md:pt-8">
      <header className="flex items-center gap-3">
        <Link
          href={(vendor ? `/vendor/${vendor.slug}` : '/') as Route}
          className="border-ink/5 text-ink grid h-10 w-10 shrink-0 place-items-center rounded-full border bg-white transition active:scale-95 md:hidden"
          aria-label="Back"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <p className="eyebrow text-ink-muted">Your basket</p>
          <h1 className="font-display text-display-xl text-ink md:text-display-xl-lg font-bold">
            Your cart
          </h1>
        </div>
      </header>

      {carts.length > 1 && (
        <VendorSwitcher carts={carts} stalls={stalls} activeId={cart.vendorId} onPick={onPick} />
      )}

      {dropped > 0 && (
        <Notice>
          {dropped === 1 ? 'One item is' : `${dropped} items are`} no longer on this menu, so{' '}
          {dropped === 1 ? 'it has' : 'they have'} been taken out of your cart.
        </Notice>
      )}

      {lines.length === 0 ? (
        <EmptyCart inline />
      ) : (
        <div className="mt-7 space-y-7">
          {/* The stall, and the way back to it. One cart is one vendor: an
              order has a single `vendor_id` and cannot be split. */}
          <section>
            {/* `flex-wrap`: at 360px a stall name and the action do not share a
                line, and a truncated stall name is worse than a second row. */}
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="font-display text-display-md text-ink font-bold">
                {vendor?.name ?? 'This stall'}
              </h2>
              {vendor && (
                <Link
                  href={`/vendor/${vendor.slug}` as Route}
                  className="text-body-sm flex shrink-0 items-center gap-0.5 whitespace-nowrap font-semibold text-orange-600 hover:text-orange-700"
                >
                  Order from this stall
                  <ChevronRight className="h-4 w-4" />
                </Link>
              )}
            </div>

            <ul className="divide-ink/5 border-ink/5 divide-y overflow-hidden rounded-2xl border bg-white">
              {lines.map(({ line, item }) => (
                <CartRow
                  key={item.id}
                  item={item}
                  line={line}
                  lineTotalKobo={lineTotals.get(item.id) ?? null}
                  onQty={(v) => setQty(cart.vendorId, item.id, v)}
                />
              ))}
            </ul>
          </section>

          <section>
            <label htmlFor="cart-note" className="font-display text-display-md text-ink font-bold">
              Note for the stall
            </label>
            <textarea
              id="cart-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => setNoteForVendor(cart.vendorId, note)}
              placeholder="No pepper for the jollof please. Extra plantain if possible."
              rows={2}
              maxLength={500}
              className="border-ink/5 text-body text-ink shadow-soft placeholder:text-ink-faint mt-3 w-full resize-none rounded-2xl border bg-white p-3.5 focus:outline-none focus:ring-2 focus:ring-orange-500/25"
            />
          </section>

          <Summary
            state={priceState}
            address={defaultAddress}
            addressesLoading={addressesLoading}
          />

          {/* One button, pinned above the nav on a phone the way the cart bar
              is, and back in the flow on desktop where nothing floats. */}
          <div className="fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] z-20 mx-auto max-w-lg px-5 md:static md:flex md:max-w-none md:justify-end md:px-0">
            <div className="md:w-72">
              <CheckoutCta
                vendorId={cart.vendorId}
                total={total}
                ready={canCheckout}
                hasAddress={Boolean(defaultAddress)}
                onAddAddress={() => setAddingAddress(true)}
              />
            </div>
          </div>
        </div>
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

/**
 * One line of the basket.
 *
 * The stepper and the line total share a row of their own under the name rather
 * than sitting beside it. At 360px the name column would be 116px wide with the
 * stepper on the right — three lines for "Chicken suya platter" — which is the
 * same measurement that put the product card's add button on its stage.
 */
function CartRow({
  item,
  line,
  lineTotalKobo,
  onQty,
}: {
  item: MenuRow;
  line: CartLine;
  lineTotalKobo: number | null;
  onQty: (v: number) => void;
}) {
  const Icon = rowIcon(item.name);
  return (
    <li className="flex items-start gap-3 p-3">
      <IconTile icon={Icon} size="lg" tint="bg-cream-100" iconClass="text-ink-muted" />
      <div className="min-w-0 flex-1 lg:flex lg:items-center lg:gap-5">
        <div className="min-w-0 lg:flex-1">
          <p className="text-body text-ink font-medium leading-snug">{item.name}</p>
          {/* The unit price as the database has it. Every total is the server's. */}
          <p className="text-body-sm text-ink-muted tabular-nums">
            {formatNaira(item.price_kobo)} each
          </p>
          {line.note && <p className="text-body-sm text-ink-faint mt-0.5 italic">{line.note}</p>}
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 lg:mt-0 lg:shrink-0 lg:justify-end lg:gap-5">
          <QuantityStepper value={line.qty} onChange={onQty} size="sm" />
          {lineTotalKobo !== null && (
            <span className="font-display text-display-md text-ink font-bold tabular-nums lg:w-24 lg:text-right">
              {formatNaira(lineTotalKobo)}
            </span>
          )}
        </div>
      </div>
      {/* 44px, not the 32px it drew before: a bin is the one control on this
          row that cannot be undone by tapping again, and it was the smallest
          target on the screen. The negative margins keep the glyph where it
          already sat, so only the hit area grew. */}
      <button
        type="button"
        onClick={() => onQty(0)}
        className="text-ink-faint hover:bg-cream-100 hover:text-ink -mr-3 -mt-3 grid h-11 w-11 shrink-0 place-items-center rounded-full transition"
        aria-label={`Remove ${item.name}`}
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

/* -------------------------------------------------------------------------- */

function Summary({
  state,
  address,
  addressesLoading,
}: {
  state: CartPriceState;
  address: { label: string; line1: string } | null;
  addressesLoading: boolean;
}) {
  // No address: the honest answer is that the total is not knowable yet, plus
  // the one action that makes it knowable.
  if (!address) {
    return (
      <section>
        <SummaryHeading />
        {addressesLoading ? (
          <div className="mt-3 space-y-2">
            <Skeleton className="h-4 w-52" />
            <Skeleton className="h-4 w-36" />
          </div>
        ) : (
          // The sentence explains; the pinned button below acts. This card used
          // to carry a second orange "Add a delivery address" of its own, which
          // put two identical calls to action on one screen and left the page
          // with no single loud thing.
          <p className="border-ink/5 text-body text-ink-muted mt-3 flex items-start gap-2.5 rounded-2xl border bg-white p-4">
            <MapPin className="text-ink-faint mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Delivery depends on how far the rider is coming, so Errand needs to know where this is
              going before it can give you a total.
            </span>
          </p>
        )}
      </section>
    );
  }

  if (state.status === 'rejected') {
    return (
      <section>
        <SummaryHeading />
        <p className="text-body-sm mt-3 flex items-start gap-2 rounded-2xl border border-orange-200 bg-orange-50 p-3.5 text-orange-800">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.message}</span>
        </p>
      </section>
    );
  }

  if (state.status !== 'priced') {
    return (
      <section>
        <SummaryHeading />
        <div className="border-ink/5 mt-3 space-y-3 rounded-2xl border bg-white p-4">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-6 w-32" />
        </div>
      </section>
    );
  }

  const p = state.price;
  return (
    <section>
      <SummaryHeading to={address.label} />
      <dl className="divide-ink/5 border-ink/5 mt-3 divide-y overflow-hidden rounded-2xl border bg-white px-4">
        <Row label="Items" value={formatNaira(p.subtotal_kobo)} />
        <Row
          label="Delivery"
          value={formatNaira(p.delivery_fee_kobo)}
          hint={
            p.distance_meters !== null
              ? `${formatDistance(p.distance_meters)} to ${address.label}`
              : undefined
          }
        />
        <Row label="Service fee" value={formatNaira(p.service_fee_kobo)} />
        <Row label="Total" value={formatNaira(p.total_kobo)} strong />
      </dl>
      <p className="text-body-sm text-ink-faint mt-3 flex items-start gap-2">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Errand works this out on the server, so it is exactly what you will be charged. It can
          move if the time of day or the market day changes before you pay.
        </span>
      </p>
    </section>
  );
}

function SummaryHeading({ to }: { to?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-display text-display-md text-ink font-bold">Your total</h2>
      {to && <span className="text-body-sm text-ink-muted min-w-0 truncate">to {to}</span>}
    </div>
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
    <div className="flex items-start justify-between gap-3 py-3">
      <dt className="min-w-0">
        <span
          className={
            strong ? 'font-display text-display-md text-ink font-bold' : 'text-body text-ink-muted'
          }
        >
          {label}
        </span>
        {hint && <span className="text-caption text-ink-faint block tabular-nums">{hint}</span>}
      </dt>
      <dd
        className={cn(
          'shrink-0 tabular-nums',
          strong
            ? 'font-display text-display-lg text-ink font-bold'
            : 'text-body text-ink font-semibold',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function CheckoutCta({
  vendorId,
  total,
  ready,
  hasAddress,
  onAddAddress,
}: {
  vendorId: string;
  total: number | null;
  ready: boolean;
  hasAddress: boolean;
  onAddAddress: () => void;
}) {
  if (!hasAddress) {
    return (
      <Button className="h-[52px] w-full rounded-2xl text-base" onClick={onAddAddress}>
        Add a delivery address
      </Button>
    );
  }
  if (!ready || total === null) {
    return (
      <Button disabled className="h-[52px] w-full rounded-2xl text-base">
        Working out your total…
      </Button>
    );
  }
  return (
    <Link
      href={`/checkout?vendor=${vendorId}` as Route}
      className="shadow-glow flex h-[52px] items-center justify-between gap-4 rounded-2xl bg-orange-500 px-5 text-white transition active:scale-[0.99]"
    >
      <span className="text-body font-semibold">Checkout</span>
      <span className="font-display text-display-md font-bold tabular-nums">
        {formatNaira(total)}
      </span>
    </Link>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-body-sm mt-5 flex items-start gap-2 rounded-2xl border border-orange-200 bg-orange-50 p-3.5 text-orange-800">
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
  stalls,
  activeId,
  onPick,
}: {
  carts: Cart[];
  stalls: Map<string, VendorRow> | null;
  activeId: string;
  onPick: (vendorId: string) => void;
}) {
  // Carts are newest-first, so the one being shown is often not the first chip
  // — and a strip that scrolls can open with the chosen chip off the right-hand
  // edge, which is how a customer ends up believing they are looking at the
  // other stall's cart. Nudging it into view is horizontal only; `nearest` on
  // the block axis is what keeps it from scrolling the page as well.
  const activeChip = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    activeChip.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  return (
    <div className="mt-5">
      <p className="eyebrow text-ink-muted">You have {carts.length} carts</p>
      <div className="scroll-x mt-2 flex gap-2 pb-1">
        {carts.map((c) => {
          const units = c.lines.reduce((n, l) => n + l.qty, 0);
          const active = c.vendorId === activeId;
          // Named, because two chips reading "3 items" ask the customer to
          // choose between two things they cannot tell apart.
          const name = stalls?.get(c.vendorId)?.name;
          return (
            <button
              key={c.vendorId}
              type="button"
              ref={active ? activeChip : undefined}
              onClick={() => onPick(c.vendorId)}
              aria-pressed={active}
              className={cn(
                'text-body-sm flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 font-semibold transition',
                active
                  ? 'border-orange-500 bg-orange-50 text-orange-700'
                  : 'border-ink/5 text-ink-muted hover:bg-cream-100 bg-white',
              )}
            >
              <Store className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[9rem] truncate">{name ?? 'This stall'}</span>
              <span
                className={cn('shrink-0 tabular-nums', active ? 'opacity-70' : 'text-ink-faint')}
              >
                · {units} item{units === 1 ? '' : 's'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function EmptyCart({ inline }: { inline?: boolean }) {
  const Heading = inline ? 'h2' : 'h1';
  return (
    <div
      className={cn(
        'mx-auto max-w-md',
        // Inline it already sits inside the page's gutter; on its own it is the page.
        inline ? 'py-10' : 'px-5 pb-16 pt-14 md:px-8',
      )}
    >
      <div className="text-center">
        <IconTile
          icon={ShoppingBag}
          size="lg"
          tint="bg-cream-100"
          iconClass="text-ink-muted"
          className="mx-auto"
        />
        {/* Inline it sits under the page's own "Your cart", so it is a section
            heading there and the page's heading when it is the whole page. */}
        <Heading className="font-display text-display-lg text-ink mt-4 font-bold">
          Your cart is empty
        </Heading>
        <p className="text-body text-ink-muted mt-2">
          Browse the stalls in Umunnachi and add what you need. Your cart stays on this phone.
        </p>
        <Link href={'/' as Route} className="mt-5 inline-flex">
          <Button variant="outline">Browse stalls</Button>
        </Link>
      </div>

      {/* Nothing in a stall is what you wanted? The app's other verb. */}
      <p className="eyebrow text-ink-muted mt-9">Or send someone</p>
      <div className="mt-3">
        <ErrandCard />
      </div>
    </div>
  );
}

/** The page's own layout in blocks, so nothing jumps when the real one lands. */
export function CartSkeleton() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-28 pt-4 md:px-8 md:pb-0 md:pt-8" aria-busy="true">
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-full md:hidden" />
        <div className="space-y-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-40" />
        </div>
      </div>

      <div className="mt-7 space-y-7">
        <section>
          <Skeleton className="mb-3 h-5 w-44" />
          <div className="divide-ink/5 border-ink/5 divide-y overflow-hidden rounded-2xl border bg-white">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-3 p-3">
                <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/5" />
                  <Skeleton className="h-3 w-24" />
                  <div className="flex items-center justify-between pt-1">
                    <Skeleton className="h-10 w-[104px] rounded-xl" />
                    <Skeleton className="h-5 w-16" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <Skeleton className="h-5 w-36" />
          <Skeleton className="mt-3 h-[74px] w-full rounded-2xl" />
        </section>

        <section>
          <Skeleton className="h-5 w-28" />
          <div className="border-ink/5 mt-3 space-y-3 rounded-2xl border bg-white p-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-6 w-32" />
          </div>
        </section>
      </div>
    </div>
  );
}
