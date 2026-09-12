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
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { Check, ChevronLeft, ShieldCheck, TriangleAlert } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/drawer';
import { AddressPicker } from '@/components/address/address-picker';
import { PaymentPicker } from '@/components/payment/payment-picker';
import { TopUpDrawer } from '@/components/payment/top-up-drawer';
import { formatNaira } from '@/lib/format';
import type { SavedAddress } from '@/lib/addresses';
import type { PaymentConfig, PaymentMethodId } from '@/lib/payments';
import { clearCart } from '@/lib/cart';
import { useCart, useCartReady } from '@/lib/use-cart';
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
        body="Pick a vendor and add something to your basket first."
        href={'/' as Route}
        cta="Browse Errand"
      />
    );
  }
  if (empty) {
    return (
      <Empty
        title="Your basket is empty"
        body="Nothing to pay for yet. Add something and come back."
        href={`/vendor/${vendorId}` as Route}
        cta="Back to the vendor"
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-5 pb-32 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href={`/cart?vendor=${vendorId}` as Route}
          className="text-ink shadow-soft grid h-10 w-10 place-items-center rounded-full bg-white md:hidden"
          aria-label="Back to your cart"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-ink-muted text-xs font-semibold uppercase tracking-wider">Checkout</p>
          <h1 className="font-display text-ink text-2xl font-bold md:text-3xl">Almost there</h1>
        </div>
      </div>

      <div className="space-y-5">
        {/* Address — Nneka's picker owns the whole selection. */}
        <AddressPicker selectedId={address?.id ?? null} onSelect={setAddress} />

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

        {/* Summary — every number from customer_price_cart, none from here. */}
        <section className="rounded-xl2 shadow-soft bg-white p-5">
          <h2 className="font-display text-ink-muted mb-3 text-sm font-bold uppercase tracking-wide">
            Order summary
          </h2>

          {quoteError ? (
            <div className="flex items-start gap-3 rounded-xl bg-orange-50 p-4">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-orange-800">{quoteError}</p>
                <button
                  onClick={() => void priceIt()}
                  className="mt-1 text-sm font-semibold text-orange-600 hover:text-orange-700"
                >
                  Try again
                </button>
              </div>
            </div>
          ) : !quote ? (
            <div className="space-y-2" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center justify-between">
                  <div className="bg-cream-200 h-3.5 w-28 animate-pulse rounded" />
                  <div className="bg-cream-200 h-3.5 w-16 animate-pulse rounded" />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2 text-sm">
              {quote.lines.map((l, i) => (
                <Row
                  key={`${l.name}-${i}`}
                  label={`${l.qty}× ${l.name}`}
                  value={formatNaira(l.line_total_kobo)}
                  muted
                />
              ))}
              <div className="bg-ink/5 my-2 h-px" />
              <Row label="Subtotal" value={formatNaira(quote.subtotal_kobo)} />
              <Row label="Delivery" value={formatNaira(quote.delivery_fee_kobo)} />
              <Row label="Service fee" value={formatNaira(quote.service_fee_kobo)} />
              {quote.tip_kobo > 0 && <Row label="Tip" value={formatNaira(quote.tip_kobo)} />}
              <div className="bg-ink/5 my-2 h-px" />
              <Row label="Total" value={formatNaira(quote.total_kobo)} strong />
            </div>
          )}
        </section>

        {payError && (
          <p
            role="alert"
            className="rounded-xl2 shadow-soft bg-orange-50 px-5 py-4 text-sm font-semibold text-orange-700"
          >
            {payError}
          </p>
        )}

        {(payment === 'card' || payment === 'transfer') && (
          <p className="text-ink-muted flex items-start gap-2 px-1 text-xs">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            You will finish on Paystack’s page and come straight back. Errand never sees your card
            number, and your order only reaches the vendor once the payment is confirmed.
          </p>
        )}
        {payment === 'cash' && (
          <p className="text-ink-muted px-1 text-xs">
            Your runner collects {quote ? formatNaira(quote.total_kobo) : 'the total'} at the door.
            Please have it ready.
          </p>
        )}
      </div>

      {/* Sticky place order */}
      <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-lg px-5 md:static md:mt-6 md:max-w-none md:px-0">
        <Button
          size="lg"
          className="w-full md:ml-auto md:flex md:w-auto"
          disabled={!canPay}
          loading={paying}
          onClick={() => void pay()}
        >
          {!address
            ? 'Add a delivery address'
            : !quote
              ? 'Working out your total…'
              : !payment
                ? 'Choose how to pay'
                : payment === 'card' || payment === 'transfer'
                  ? `Pay ${formatNaira(total)} on Paystack`
                  : `Place order · ${formatNaira(total)}`}
        </Button>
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
          <div className="shadow-glow mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white">
            <Check className="h-8 w-8" />
          </div>
          <h2 className="font-display text-ink mt-4 text-2xl font-bold">
            Order placed{placed?.ref ? ` · ${placed.ref}` : ''}
          </h2>
          <p className="text-ink-muted mt-2 text-sm">
            {placed?.payment.method === 'cash'
              ? `Paid at the door — have ${formatNaira(placed.total_kobo)} ready. The vendor has your order.`
              : `${formatNaira(placed?.total_kobo ?? 0)} paid from your Errand wallet. The vendor has your order.`}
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

function Row({
  label,
  value,
  strong,
  muted,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span
        className={
          strong
            ? 'font-display text-ink text-base font-bold'
            : muted
              ? 'text-ink-muted min-w-0 truncate'
              : 'text-ink-muted'
        }
      >
        {label}
      </span>
      <span
        className={
          strong
            ? 'font-display text-ink text-lg font-bold'
            : muted
              ? 'text-ink-muted shrink-0'
              : 'text-ink font-semibold'
        }
      >
        {value}
      </span>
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
      <h1 className="font-display text-ink text-2xl font-bold">{title}</h1>
      <p className="text-ink-muted mt-2 text-sm">{body}</p>
      <Link href={href} className="mt-6 inline-block w-full">
        <Button size="lg" className="w-full">
          {cta}
        </Button>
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
      return 'That vendor has closed. Nothing has been charged.';
    case 'item_not_available':
      return details
        ? `Something in your basket has just sold out (${details}). Update your cart and come back.`
        : 'Something in your basket has just sold out. Update your cart and come back.';
    case 'below_minimum_basket':
      return 'Your basket is below this vendor’s minimum order. Add a little more.';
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
