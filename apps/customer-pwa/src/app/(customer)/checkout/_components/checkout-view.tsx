'use client';

/**
 * Checkout — the last screen before Errand takes money.
 *
 * Three slices meet here and the seam between them is worth naming, because it
 * is the reason this page could be built by three people at once:
 *
 *   Nneka  the cart (localStorage, per vendor) and `AddressPicker`
 *   Ifeoma `place_order` and `customer_price_cart` behind it
 *   Ekene  `PaymentPicker`, the top-up, and the button that pays
 *
 * THE PAGE NEVER ADDS UP A PRICE. Every figure below comes from
 * `customer_price_cart`, which runs the identical validation and pricing path
 * `place_order` is about to run and writes nothing. So "the order that reaches
 * the vendor is the order the customer saw" holds because it is literally the
 * same call, not because two implementations happen to agree. A cart that
 * cannot be placed cannot be shown a total either — `vendor_not_open`,
 * `item_not_available` and `below_minimum_basket` all surface here rather than
 * at the Pay button.
 *
 * WHAT HAPPENS WHEN YOU PRESS PAY depends on how you are paying, and the
 * difference matters:
 *
 *   wallet / cash  the money settles inside `place_order`'s own transaction and
 *                  the order goes straight to the vendor.
 *   card/transfer  the order is created at `created` — invisible to the vendor
 *                  — and you are sent to Paystack. It reaches the vendor only
 *                  when the money is confirmed. An order must never be cooked
 *                  before it is paid for.
 *
 * The surface is the rebuild's system: four sections that are each a heading and
 * its content, the items folded away behind one line because by this screen the
 * customer has already read them, and exactly one orange thing — the button
 * that pays, pinned above the nav on a phone the way the cart bar is.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { Check, ChevronDown, ChevronLeft, MapPin, ShieldCheck, TriangleAlert } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Drawer } from '@/components/drawer';
import { AddressPicker } from '@/components/address/address-picker';
import { PaymentPicker } from '@/components/payment/payment-picker';
import { TopUpDrawer } from '@/components/payment/top-up-drawer';
import { formatNaira } from '@/lib/format';
import type { SavedAddress } from '@/lib/addresses';
import type { PaymentConfig, PaymentMethodId } from '@/lib/payments';
import { clearCart } from '@/lib/cart';
import { useCart, useCartReady } from '@/lib/use-cart';
import { cn } from '@/lib/cn';
import {
  newIdempotencyKey,
  payForOrder,
  type PlacedOrder,
} from '@/app/(customer)/_lib/payment-actions';

interface QuoteLine {
  name: string;
  qty: number;
  unit?: string | null;
  unit_price_kobo: number;
  line_total_kobo: number;
}

interface Quote {
  subtotal_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  tip_kobo: number;
  total_kobo: number;
  distance_meters: number | null;
  lines: QuoteLine[];
}

export function CheckoutView() {
  const params = useSearchParams();
  const vendorId = params.get('vendor') ?? '';
  const cartReady = useCartReady();
  const cart = useCart(vendorId);

  const [address, setAddress] = useState<SavedAddress | null>(null);
  const [payment, setPayment] = useState<PaymentMethodId | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [topUp, setTopUp] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const [askAddress, setAskAddress] = useState(false);

  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [pricing, setPricing] = useState(false);

  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);

  /**
   * One key per checkout attempt, held across retries. `place_order` is
   * idempotent on it: a double-tapped Pay, or a retry after the connection
   * dropped mid-request, returns the SAME order rather than making a second
   * one. It is regenerated only once an order has actually been placed.
   */
  const idemRef = useRef<string | null>(null);

  const lines = useMemo(
    () =>
      (cart?.lines ?? []).map((l) => ({ menu_item_id: l.menuItemId, qty: l.qty, note: l.note })),
    [cart],
  );
  const empty = cartReady && lines.length === 0;

  /** The payload both the quote and the order are built from — one shape, one source. */
  const basePayload = useMemo(() => {
    if (!vendorId || lines.length === 0 || !address) return null;
    return {
      type: 'vendor_order',
      vendor_id: vendorId,
      items: lines,
      dropoff: { address_id: address.id },
      tip_kobo: 0,
      ...(cart?.noteForVendor ? { notes_for_vendor: cart.noteForVendor } : {}),
    };
  }, [vendorId, lines, address, cart?.noteForVendor]);

  const priceIt = useCallback(async () => {
    if (!basePayload) {
      setQuote(null);
      return;
    }
    setPricing(true);
    setQuoteError(null);
    try {
      const sb = createBrowserClient();
      const { data, error } = await sb.rpc('customer_price_cart', { _payload: basePayload });
      if (error) throw error;
      setQuote(data as unknown as Quote);
    } catch (e) {
      const err = e as { message?: string; details?: string };
      setQuote(null);
      setQuoteError(quoteMessage(err.message, err.details));
    } finally {
      setPricing(false);
    }
  }, [basePayload]);

  useEffect(() => {
    void priceIt();
  }, [priceIt]);

  const total = quote?.total_kobo ?? 0;
  const shortfall = paymentConfig ? Math.max(0, total - paymentConfig.walletBalanceKobo) : 0;
  const canPay = Boolean(basePayload && quote && payment && !paying && !pricing);

  async function pay() {
    if (!basePayload || !payment || !quote) return;
    setPaying(true);
    setPayError(null);
    idemRef.current ??= await newIdempotencyKey();

    const result = await payForOrder({
      ...basePayload,
      payment_method: payment,
      idempotency_key: idemRef.current,
    });

    if (!result.ok) {
      setPayError(result.message);
      setPaying(false);
      // A failed attempt keeps its key: retrying must not make a second order.
      return;
    }

    const order = result.data;
    if (order.payment.state === 'redirect' && order.payment.authorization_url) {
      // The order exists at `created` and no vendor can see it. Nothing is
      // cleared here — if the customer abandons Paystack, their cart is still
      // where they left it.
      window.location.assign(order.payment.authorization_url);
      return;
    }

    if (order.payment.state === 'settled') {
      clearCart(vendorId);
      idemRef.current = null;
      setPlaced(order);
      setPaying(false);
      return;
    }

    // 'pending' with no url: the order is saved but not paid for. Say so
    // exactly, rather than showing a success screen over an unpaid order.
    setPayError(
      'Your order is saved but the payment did not start. Nothing has been charged — open your orders and try paying again.',
    );
    setPaying(false);
  }

  if (cartReady && !vendorId) {
    return (
      <Empty
        title="There is no cart to check out"
        body="Pick a stall and add something to your basket first."
        href={'/' as Route}
        cta="Browse stalls"
      />
    );
  }
  if (empty) {
    return (
      <Empty
        title="Your basket is empty"
        body="Nothing to pay for yet. Add something and come back."
        href={`/vendor/${vendorId}` as Route}
        cta="Back to the stall"
      />
    );
  }

  const units = quote ? quote.lines.reduce((n, l) => n + l.qty, 0) : 0;

  return (
    <div className="mx-auto max-w-3xl px-5 pb-28 pt-4 md:px-8 md:pb-0 md:pt-8">
      <header className="flex items-center gap-3">
        <Link
          href={`/cart?vendor=${vendorId}` as Route}
          className="border-ink/5 text-ink grid h-10 w-10 shrink-0 place-items-center rounded-full border bg-white transition active:scale-95 md:hidden"
          aria-label="Back to your cart"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <p className="eyebrow text-ink-muted">Checkout</p>
          <h1 className="font-display text-display-xl text-ink md:text-display-xl-lg font-bold">
            Almost there
          </h1>
        </div>
      </header>

      <div className="mt-7 space-y-7">
        {/* Address — Nneka's picker owns the whole selection. */}
        <AddressPicker
          selectedId={address?.id ?? null}
          onSelect={setAddress}
          openRequest={askAddress}
          onOpenRequestHandled={() => setAskAddress(false)}
        />

        {/* What is in the order, folded away. By this screen it has already been
            read once on the cart page; one line is enough to check it is the
            right basket, and the fold opens in place for the customer who wants
            to be sure. */}
        <section>
          <h2 className="font-display text-display-md text-ink mb-3 font-bold">Your order</h2>
          {!address ? (
            // Without a dropoff there is nothing to price and nothing to wait
            // for, so this said so with a skeleton that shimmered for ever.
            <p className="border-ink/5 text-body text-ink-muted rounded-2xl border bg-white p-4">
              Errand shows you the basket it is about to charge for once it knows where the order is
              going.
            </p>
          ) : quote ? (
            <div className="border-ink/5 overflow-hidden rounded-2xl border bg-white">
              <button
                type="button"
                onClick={() => setItemsOpen((o) => !o)}
                aria-expanded={itemsOpen}
                className="hover:bg-cream-100 flex w-full items-center justify-between gap-3 p-4 text-left transition"
              >
                <span className="text-body text-ink min-w-0 tabular-nums">
                  {units} item{units === 1 ? '' : 's'} · {formatNaira(quote.subtotal_kobo)}
                </span>
                <span className="text-body-sm text-ink-muted flex shrink-0 items-center gap-1 font-semibold">
                  {itemsOpen ? 'Hide' : 'See them'}
                  <ChevronDown
                    className={cn('h-4 w-4 transition-transform', itemsOpen && 'rotate-180')}
                  />
                </span>
              </button>
              {itemsOpen && (
                <ul className="divide-ink/5 border-ink/5 divide-y border-t">
                  {quote.lines.map((l, i) => (
                    <li
                      key={`${l.name}-${i}`}
                      className="flex items-start justify-between gap-3 px-4 py-3"
                    >
                      <span className="text-body-sm text-ink min-w-0">
                        <span className="text-ink-muted tabular-nums">{l.qty}×</span> {l.name}
                        {l.unit && <span className="text-ink-muted"> · {l.unit}</span>}
                      </span>
                      <span className="text-body-sm text-ink shrink-0 font-semibold tabular-nums">
                        {formatNaira(l.line_total_kobo)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : quoteError ? null : (
            <Skeleton className="h-14 w-full rounded-2xl" />
          )}
        </section>

        {/* Payment — options come from `customer_payment_config`. Cash appears
            only while `runner.cash_enabled` is true, which it is not by
            default; nothing here hardcodes it either way. */}
        <PaymentPicker
          selected={payment}
          onSelect={setPayment}
          totalKobo={quote ? total : undefined}
          onConfig={setPaymentConfig}
          onTopUp={() => setTopUp(true)}
        />

        {/* The money — every number from customer_price_cart, none from here. */}
        <section>
          <h2 className="font-display text-display-md text-ink mb-3 font-bold">What you pay</h2>

          {!address ? (
            <p className="border-ink/5 text-body text-ink-muted flex items-start gap-2.5 rounded-2xl border bg-white p-4">
              <MapPin className="text-ink-faint mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Delivery depends on how far the rider is coming, so Errand needs a delivery address
                before it can give you a total.
              </span>
            </p>
          ) : quoteError ? (
            <div className="flex items-start gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <div className="min-w-0">
                <p className="text-body font-semibold text-orange-800">{quoteError}</p>
                <button
                  onClick={() => void priceIt()}
                  className="text-body-sm mt-1 font-semibold text-orange-700 hover:text-orange-800"
                >
                  Try again
                </button>
              </div>
            </div>
          ) : !quote ? (
            <div
              className="border-ink/5 space-y-3 rounded-2xl border bg-white p-4"
              aria-busy="true"
            >
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-6 w-32" />
            </div>
          ) : (
            <dl className="divide-ink/5 border-ink/5 divide-y overflow-hidden rounded-2xl border bg-white px-4">
              <Row label="Items" value={formatNaira(quote.subtotal_kobo)} />
              <Row label="Delivery" value={formatNaira(quote.delivery_fee_kobo)} />
              <Row label="Service fee" value={formatNaira(quote.service_fee_kobo)} />
              {quote.tip_kobo > 0 && <Row label="Tip" value={formatNaira(quote.tip_kobo)} />}
              <Row label="Total" value={formatNaira(quote.total_kobo)} strong />
            </dl>
          )}
        </section>

        {payError && (
          <p
            role="alert"
            className="text-body-sm rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3.5 font-semibold text-orange-800"
          >
            {payError}
          </p>
        )}

        {(payment === 'card' || payment === 'transfer') && (
          <p className="text-body-sm text-ink-faint flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>
              You will finish on Paystack’s page and come straight back. Errand never sees your card
              number, and your order only reaches the stall once the payment is confirmed. Unpaid
              orders are cancelled automatically after 30 minutes.
            </span>
          </p>
        )}
        {payment === 'cash' && (
          <p className="text-body-sm text-ink-faint">
            Your runner collects {quote ? formatNaira(quote.total_kobo) : 'the total'} at the door.
            Please have it ready.
          </p>
        )}
      </div>

      {/* One button, pinned above the nav on a phone the way the cart bar is,
          and back in the flow on desktop where nothing floats. */}
      <div className="fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] z-20 mx-auto max-w-lg px-5 md:static md:mt-7 md:flex md:max-w-none md:justify-end md:px-0">
        <div className="md:w-72">
          <PayButton
            address={address}
            quote={quote}
            payment={payment}
            total={total}
            canPay={canPay}
            paying={paying}
            onPay={() => void pay()}
            onAddAddress={() => setAskAddress(true)}
          />
        </div>
      </div>

      <TopUpDrawer
        open={topUp}
        onOpenChange={setTopUp}
        minTopUpKobo={paymentConfig?.minTopUpKobo ?? 50000}
        suggestedKobo={shortfall}
      />

      {/* Order placed — only ever shown over a payment that actually settled. */}
      <Drawer open={Boolean(placed)} onOpenChange={(o) => !o && setPlaced(null)} hideClose>
        <div className="py-4 text-center">
          <div className="shadow-float mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white">
            <Check className="h-8 w-8" strokeWidth={2.5} />
          </div>
          <h2 className="font-display text-display-lg text-ink mt-4 font-bold">
            Order placed{placed?.ref ? ` · ${placed.ref}` : ''}
          </h2>
          <p className="text-body text-ink-muted mt-2">
            {placed?.payment.method === 'cash'
              ? `Paid at the door — have ${formatNaira(placed.total_kobo)} ready. The stall has your order.`
              : `${formatNaira(placed?.total_kobo ?? 0)} paid from your Errand wallet. The stall has your order.`}
          </p>
          <div className="mt-6 flex gap-3">
            <Link href={'/' as Route} className="flex-1">
              <Button variant="outline" className="w-full">
                Keep browsing
              </Button>
            </Link>
            <Link href={`/orders/${placed?.order_id ?? ''}` as Route} className="flex-1">
              <Button className="w-full">Track order</Button>
            </Link>
          </div>
        </div>
      </Drawer>
    </div>
  );
}

/**
 * The one loud thing on the screen. It says what it will do and what it will
 * cost, and it never says "Pay" over a total the server has not given us.
 *
 * With no address it used to read "Add a delivery address" and be disabled —
 * a button naming an action it would not perform, which is the one thing a
 * button must never do. It now opens the address drawer, which is what the
 * words say.
 */
function PayButton({
  address,
  quote,
  payment,
  total,
  canPay,
  paying,
  onPay,
  onAddAddress,
}: {
  address: SavedAddress | null;
  quote: Quote | null;
  payment: PaymentMethodId | null;
  total: number;
  canPay: boolean;
  paying: boolean;
  onPay: () => void;
  onAddAddress: () => void;
}) {
  if (!address) {
    return (
      <Button className="h-[52px] w-full rounded-2xl text-base" onClick={onAddAddress}>
        Add a delivery address
      </Button>
    );
  }

  const label = !quote
    ? 'Working out your total…'
    : !payment
      ? 'Choose how to pay'
      : payment === 'card' || payment === 'transfer'
        ? `Pay ${formatNaira(total)} on Paystack`
        : `Place order · ${formatNaira(total)}`;

  return (
    <Button
      className="h-[52px] w-full rounded-2xl text-base tabular-nums"
      disabled={!canPay}
      loading={paying}
      onClick={onPay}
    >
      {label}
    </Button>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt
        className={
          strong ? 'font-display text-display-md text-ink font-bold' : 'text-body text-ink-muted'
        }
      >
        {label}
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

function Empty({
  title,
  body,
  href,
  cta,
}: {
  title: string;
  body: string;
  href: Route;
  cta: string;
}) {
  return (
    <div className="mx-auto max-w-md px-5 pb-24 pt-16 text-center md:px-8">
      <h1 className="font-display text-display-lg text-ink font-bold">{title}</h1>
      <p className="text-body text-ink-muted mt-2">{body}</p>
      <Link href={href} className="mt-6 inline-block w-full">
        <Button className="h-[52px] w-full rounded-2xl text-base">{cta}</Button>
      </Link>
    </div>
  );
}

/**
 * `customer_price_cart` raises the same codes `place_order` does, so a basket
 * that cannot be bought says why on the summary instead of at the Pay button.
 */
function quoteMessage(code?: string, details?: string | null): string {
  switch (code) {
    case 'vendor_not_open':
      return 'That stall has closed. Nothing has been charged.';
    case 'item_not_available':
      return details
        ? `Something in your basket has just sold out (${details}). Update your cart and come back.`
        : 'Something in your basket has just sold out. Update your cart and come back.';
    case 'below_minimum_basket':
      return 'Your basket is below this stall’s minimum order. Add a little more.';
    case 'too_many_items':
      return 'That basket is larger than Errand accepts in one order.';
    case 'addresses_not_available':
    case 'address_not_found':
      return 'We could not find that delivery address. Choose another one.';
    case 'point_outside_service_area':
      return 'That address is outside the area Errand delivers to.';
    case 'not_authenticated':
      return 'Your session has expired. Sign in again.';
    default:
      return 'We could not work out your total. Nothing has been charged — try again.';
  }
}
