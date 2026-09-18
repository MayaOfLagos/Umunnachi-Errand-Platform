'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import {
  AlertCircle,
  Banknote,
  Check,
  Clock,
  CreditCard,
  Crosshair,
  Fuel,
  Loader2,
  MapPin,
  Package,
  Pill,
  ShoppingBasket,
  Smartphone,
  Wallet,
  Zap,
} from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { payForOrder } from '@/app/(customer)/_lib/payment-actions';
import { Button } from '@/components/ui/button';
import { formatDistance, formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';
import {
  errandPayload,
  placeErrand,
  quoteErrand,
  readFailure,
  type ErrandOptions,
  type ErrandQuote,
  type PaymentConfig,
  type PaymentMethod,
  type PlacedErrand,
} from '@/lib/errand';
import { startErrandDispatch } from './_lib/actions';

const suggestions = [
  { icon: ShoppingBasket, label: 'Buy from Oye Market' },
  { icon: Zap, label: 'Pay NEPA bill' },
  { icon: Package, label: 'Collect package' },
  { icon: Pill, label: 'Buy medicine' },
  { icon: Fuel, label: 'Buy fuel' },
  { icon: Smartphone, label: 'Buy airtime' },
];

type Located = { lng: number; lat: number; source: 'device' | 'village' };

export function ErrandForm({
  options,
  payment,
}: {
  options: ErrandOptions;
  payment: PaymentConfig;
}) {
  const supabase = useMemo(() => createBrowserClient(), []);

  const [text, setText] = useState('');
  const [budget, setBudget] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [label, setLabel] = useState('');
  const [villageId, setVillageId] = useState(options.villages[0]?.id ?? '');
  const [device, setDevice] = useState<{ lng: number; lat: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const [quote, setQuote] = useState<ErrandQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlacedErrand | null>(null);

  // Which methods exist is the server's answer, never this component's.
  // `cash_enabled` ships false and the contract is explicit that the option is
  // then ABSENT, not greyed out — so cash is filtered out of the list rather
  // than rendered disabled, and nothing here hardcodes it either way.
  const methods = useMemo(
    () =>
      (
        [
          {
            id: 'wallet' as const,
            label: 'Errand wallet',
            hint: payment.hasWallet
              ? `${formatNaira(payment.walletBalanceKobo)} available`
              : 'No balance yet',
            icon: Wallet,
            enabled: payment.walletEnabled,
          },
          {
            id: 'card' as const,
            label: 'Card or bank transfer',
            hint: 'Paystack · you finish paying on their page',
            icon: CreditCard,
            enabled: payment.cardEnabled,
          },
          {
            id: 'cash' as const,
            label: 'Cash on delivery',
            hint: 'Pay your runner at the door',
            icon: Banknote,
            enabled: payment.cashEnabled,
          },
        ] as const
      ).filter((m) => m.enabled),
    [payment],
  );

  const [method, setMethod] = useState<PaymentMethod>(() => methods[0]?.id ?? 'wallet');

  // One key per attempt. The same key on every retry is what stops a
  // double-tapped Place from becoming two errands; a new one is minted only
  // after an order actually exists.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const budgetNaira = Number.parseInt(budget.replace(/[^\d]/g, '') || '0', 10);
  const budgetKobo = budgetNaira * 100;

  const village = options.villages.find((v) => v.id === villageId) ?? null;

  // Memoised because `payload` below depends on it and the quote effect depends
  // on `payload`: a fresh object every render would restart the debounce on
  // every render, and the quote's own setState would then render again. The
  // dependency list is the two coordinates, not the objects holding them.
  const deviceLng = device?.lng ?? null;
  const deviceLat = device?.lat ?? null;
  const villageLng = village?.lng ?? null;
  const villageLat = village?.lat ?? null;

  const point: Located | null = useMemo(() => {
    if (deviceLng !== null && deviceLat !== null) {
      return { lng: deviceLng, lat: deviceLat, source: 'device' };
    }
    if (villageLng !== null && villageLat !== null) {
      return { lng: villageLng, lat: villageLat, source: 'village' };
    }
    return null;
  }, [deviceLng, deviceLat, villageLng, villageLat]);

  const descriptionOk = text.trim().length >= 10;
  const budgetOk = budgetKobo >= options.minBudgetKobo && budgetKobo <= options.maxBudgetKobo;
  const dropoffOk = line1.trim().length >= 3 && point !== null;
  const quotable = budgetOk && dropoffOk;
  const ready = quotable && descriptionOk && quote !== null && !quoting && methods.length > 0;

  // Said before the button is pressed rather than discovered after it. The
  // server refuses this too — `insufficient_wallet_balance`, with the exact
  // shortfall in the raise — and that refusal is what actually protects the
  // money; this only saves the customer the round trip.
  const walletShortBy =
    method === 'wallet' && quote ? Math.max(0, quote.totalKobo - payment.walletBalanceKobo) : 0;

  const payload = useMemo(() => {
    if (!point) return null;
    return errandPayload({
      description: text,
      budgetKobo,
      dropoff: {
        line1,
        line2,
        label,
        lng: point.lng,
        lat: point.lat,
        villageId: villageId || undefined,
      },
    });
  }, [text, budgetKobo, line1, line2, label, point, villageId]);

  // The price, from the server, every time the thing being priced changes.
  // `customer_price_cart` runs the identical path place_order will run, so the
  // number below the button is the number about to be charged — not an estimate
  // this component worked out for itself.
  const seq = useRef(0);
  useEffect(() => {
    if (!quotable || !payload) {
      setQuote(null);
      setQuoteError(null);
      setQuoting(false);
      return;
    }

    const mine = ++seq.current;
    setQuoting(true);
    const timer = setTimeout(() => {
      quoteErrand(supabase, payload)
        .then((q) => {
          if (seq.current !== mine) return;
          setQuote(q);
          setQuoteError(null);
        })
        .catch((err: unknown) => {
          if (seq.current !== mine) return;
          setQuote(null);
          setQuoteError(readFailure(err).message);
        })
        .finally(() => {
          if (seq.current === mine) setQuoting(false);
        });
    }, 350);

    return () => clearTimeout(timer);
    // `payload` already folds in every field the price depends on.
  }, [supabase, payload, quotable]);

  const locate = useCallback(() => {
    setLocateError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocateError('This device cannot share a location. Your village centre will be used.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDevice({ lng: pos.coords.longitude, lat: pos.coords.latitude });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocateError('Location not shared. Your village centre will be used instead.');
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, []);

  const submit = useCallback(async () => {
    if (!payload || placing) return;
    setPlacing(true);
    setPlaceError(null);
    try {
      // Fix-second R4. A card or bank-transfer errand is placed through
      // `payments-checkout`, as a stall order is at checkout: `place_order` on
      // its own cannot reach Paystack, so called straight from here it always
      // came back with no `authorization_url` and the customer was never sent to
      // pay (E14659 and E14661 sat at `created` for that reason).
      if (method === 'card' || method === 'transfer') {
        const paid = await payForOrder({
          ...payload,
          payment_method: method,
          idempotency_key: idempotencyKey,
        });
        if (!paid.ok) {
          setPlaceError(paid.message);
          return;
        }
        const order = paid.data;
        // A card payment is not finished here: the order exists at `created`,
        // invisible to any runner, and the customer has to go and pay. Sending
        // them to Paystack IS the rest of the flow, so it happens before the
        // success panel rather than being offered as a link they might not press.
        if (order.payment?.state === 'redirect' && order.payment.authorization_url) {
          window.location.assign(order.payment.authorization_url);
          return;
        }
        setPlaced({
          orderId: order.order_id,
          ref: order.ref,
          status: order.status,
          totalKobo: order.total_kobo,
          paymentState: order.payment?.state ?? null,
          authorizationUrl: order.payment?.authorization_url ?? null,
        });
        setIdempotencyKey(crypto.randomUUID());
        return;
      }

      const result = await placeErrand(supabase, payload, idempotencyKey, method);

      // Paid from the wallet inside `place_order`, so the errand is already at
      // `ready_for_pickup` (fix-second R4). It has no stall to send it to
      // dispatch, so the customer's app starts the rider search; it runs after
      // the response and nobody waits on it.
      if (result.status === 'ready_for_pickup') {
        void startErrandDispatch(result.orderId).catch(() => undefined);
      }

      setPlaced(result);
      setIdempotencyKey(crypto.randomUUID());
    } catch (err) {
      setPlaceError(readFailure(err).message);
    } finally {
      setPlacing(false);
    }
  }, [supabase, payload, idempotencyKey, placing, method]);

  /**
   * "Send another" used to be a link to `/errand/new` from `/errand/new`: a
   * soft navigation to the page you are already on, which keeps this
   * component mounted and every piece of its state — so the button did
   * nothing at all. It clears the form instead.
   */
  function again() {
    setPlaced(null);
    setPlaceError(null);
    setText('');
    setBudget('');
    setLine1('');
    setLine2('');
    setLabel('');
    setQuote(null);
    setQuoteError(null);
  }

  if (placed) {
    return <ErrandPlaced placed={placed} budgetKobo={budgetKobo} method={method} onAgain={again} />;
  }

  return (
    <div className="space-y-5">
      {/* What the errand is */}
      <div className="border-ink/5 rounded-2xl border bg-white p-4">
        <label htmlFor="errand-description" className="sr-only">
          Describe your errand
        </label>
        <textarea
          id="errand-description"
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, options.maxDescription))}
          placeholder="e.g. Buy 2 loaves of Agege bread from Sunrise Bakery + 1 tin of Peak milk from Oye Market. Deliver everything to my house at 12 Market Road."
          rows={5}
          className="text-body text-ink placeholder:text-ink-faint w-full resize-none rounded-xl bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/25"
        />
        <div className="border-ink/5 text-caption mt-4 flex items-center justify-between border-t pt-3">
          <span className="text-ink-faint">Be specific to help your runner</span>
          <span className="font-semibold tabular-nums text-orange-600">
            {text.length}/{options.maxDescription}
          </span>
        </div>
      </div>

      <div>
        <p className="eyebrow text-ink-muted mb-2">Quick suggestions</p>
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setText((prev) => (prev ? `${prev}\n• ${s.label}` : `• ${s.label}`))}
              className="border-ink/10 text-body-sm text-ink-soft inline-flex h-11 items-center gap-2 rounded-full border bg-white px-4 font-semibold transition active:scale-95"
            >
              <s.icon className="h-4 w-4 text-orange-600" />
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* What the runner may spend */}
      <div className="border-ink/5 rounded-2xl border bg-white p-4">
        <label htmlFor="errand-budget" className="eyebrow text-ink-muted">
          Spending limit
        </label>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-display text-display-lg text-ink-faint font-bold">₦</span>
          {/* Grouped as it is typed. The state stays bare digits — the payload
              is `budgetKobo`, unchanged — but ₦9000000 at 28px is a number
              nobody can read back to themselves, and this is the only figure
              on the money path the customer types rather than is shown. */}
          <input
            id="errand-budget"
            value={budget ? Number(budget).toLocaleString('en-NG') : ''}
            onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
            placeholder="0"
            inputMode="numeric"
            className="font-display text-display-xl text-ink placeholder:text-ink-faint min-w-0 flex-1 rounded-xl bg-transparent font-bold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/25"
          />
        </div>
        {/* The budget is charged up front with the fees (20260914000001), and
            the change comes back to the wallet at delivery. This line used to
            say Errand does not charge it, which stopped being true that day. */}
        <p className="bg-cream-100 text-body-sm text-ink-muted mt-3 rounded-xl px-3 py-2">
          The most your runner may spend on the goods. You pay it now, with the fees, and whatever
          they do not spend comes back to your Errand wallet. Add a little room so they do not come
          up short.
        </p>
        {budget !== '' && !budgetOk ? (
          <p className="text-body-sm mt-2 font-semibold text-orange-600">
            A spending limit has to be between {formatNaira(options.minBudgetKobo)} and{' '}
            {formatNaira(options.maxBudgetKobo)}.
          </p>
        ) : null}
      </div>

      {/* Where it is going */}
      <div className="border-ink/5 rounded-2xl border bg-white p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600">
            <MapPin className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-display-sm text-ink font-semibold">Deliver to</p>
            <p className="text-caption text-ink-muted truncate">
              {point?.source === 'device'
                ? 'Using your exact location'
                : village
                  ? `Measured from the centre of ${village.name}`
                  : 'Pick a village so the fee can be measured'}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="errand-line1" className="sr-only">
              Street address
            </label>
            <input
              id="errand-line1"
              value={line1}
              onChange={(e) => setLine1(e.target.value.slice(0, 120))}
              placeholder="12 Market Road"
              className="border-ink/10 text-body text-ink placeholder:text-ink-faint h-[52px] w-full rounded-2xl border bg-white px-4 focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="errand-line2" className="sr-only">
                Landmark
              </label>
              <input
                id="errand-line2"
                value={line2}
                onChange={(e) => setLine2(e.target.value.slice(0, 120))}
                placeholder="Blue gate, beside the church"
                className="border-ink/10 text-body text-ink placeholder:text-ink-faint h-[52px] w-full rounded-2xl border bg-white px-4 focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
              />
            </div>
            <div>
              <label htmlFor="errand-label" className="sr-only">
                Name this address
              </label>
              <input
                id="errand-label"
                value={label}
                onChange={(e) => setLabel(e.target.value.slice(0, 40))}
                placeholder="Home"
                className="border-ink/10 text-body text-ink placeholder:text-ink-faint h-[52px] w-full rounded-2xl border bg-white px-4 focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
              />
            </div>
          </div>

          {options.villages.length > 0 ? (
            <div>
              <label htmlFor="errand-village" className="sr-only">
                Village
              </label>
              <select
                id="errand-village"
                value={villageId}
                onChange={(e) => setVillageId(e.target.value)}
                className="border-ink/10 text-body text-ink h-[52px] w-full rounded-2xl border bg-white px-4 focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
              >
                {options.villages.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <button
            type="button"
            onClick={locate}
            disabled={locating}
            className={cn(
              'text-body-sm inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed font-semibold transition',
              device
                ? 'border-emerald-500 bg-emerald-50 text-emerald-600'
                : 'border-ink/15 text-ink-muted bg-white',
              locating && 'opacity-60',
            )}
          >
            {locating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : device ? (
              <Check className="h-4 w-4" />
            ) : (
              <Crosshair className="h-4 w-4" />
            )}
            {device ? 'Using your exact location' : 'Use my exact location'}
          </button>

          {locateError ? <p className="text-body-sm text-ink-muted">{locateError}</p> : null}
        </div>
      </div>

      {/* How it is paid for. The list comes from customer_payment_config: a
          method the platform has switched off is absent, not greyed out. */}
      <div className="border-ink/5 rounded-2xl border bg-white p-4">
        <p className="eyebrow text-ink-muted">How you&apos;ll pay</p>

        {methods.length === 0 ? (
          <p className="text-body-sm text-ink-muted mt-3">
            No payment method is available right now, so an errand cannot be placed. Try again
            shortly.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {methods.map((m) => {
              const active = method === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  aria-pressed={active}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition',
                    active ? 'border-orange-500 bg-orange-50' : 'border-ink/10 bg-white',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-9 w-9 shrink-0 place-items-center rounded-xl',
                      active ? 'bg-orange-500 text-white' : 'bg-cream-100 text-ink-muted',
                    )}
                  >
                    <m.icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="text-body text-ink block font-semibold">{m.label}</span>
                    <span className="text-caption text-ink-muted block">{m.hint}</span>
                  </span>
                  {active ? (
                    <Check className="h-4 w-4 shrink-0 text-orange-600" strokeWidth={2.5} />
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        {walletShortBy > 0 ? (
          <p className="text-body-sm mt-3 font-semibold text-orange-600">
            {formatNaira(walletShortBy)} short.{' '}
            <Link href="/wallet" className="underline">
              Top up your wallet
            </Link>{' '}
            or pay by card.
          </p>
        ) : null}
      </div>

      {/* What it costs */}
      <div className="bg-cream-100 rounded-2xl p-4">
        <p className="eyebrow text-ink-muted">You pay now</p>

        {quote ? (
          <>
            <p className="font-display text-display-xl text-ink mt-1 font-bold tabular-nums">
              {formatNaira(quote.totalKobo)}
            </p>
            <dl className="border-ink/10 text-body-sm mt-3 space-y-1.5 border-t pt-3">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Goods, up to</dt>
                <dd className="text-ink font-semibold tabular-nums">
                  {formatNaira(quote.goodsKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-muted">
                  Delivery
                  {quote.distanceMeters != null ? (
                    <span className="text-ink-faint">
                      {' '}
                      · {formatDistance(quote.distanceMeters)}
                      {quote.pickupName ? ` from ${quote.pickupName}` : ''}
                    </span>
                  ) : null}
                </dt>
                <dd className="text-ink font-semibold tabular-nums">
                  {formatNaira(quote.deliveryFeeKobo)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-muted">Errand service fee</dt>
                <dd className="text-ink font-semibold tabular-nums">
                  {formatNaira(quote.serviceFeeKobo)}
                </dd>
              </div>
            </dl>
          </>
        ) : quoting ? (
          <p className="font-display text-display-xl text-ink-faint mt-1 font-bold">Pricing…</p>
        ) : (
          // A lone em dash at 28px read as a broken element rather than as an
          // absent number. Errand does not guess a fee, so this says what is
          // still missing instead of drawing a placeholder for it.
          <p className="text-body text-ink-muted mt-1">
            {!budgetOk
              ? 'Set a spending limit and Errand will price the trip.'
              : 'Say where it is going and Errand will price the trip.'}
          </p>
        )}

        <div className="mt-3 rounded-2xl bg-white px-3 py-3">
          <p className="text-body-sm text-ink font-semibold">What is not spent comes back</p>
          <p className="text-caption text-ink-muted mt-1">
            {budgetKobo > 0
              ? `Errand holds up to ${formatNaira(budgetKobo)} for the goods. Your runner is paid back what they actually spend, and the rest goes back to your Errand wallet when the errand is delivered.`
              : 'Errand holds the limit you set for the goods. Your runner is paid back what they actually spend, and the rest goes back to your Errand wallet when the errand is delivered.'}
          </p>
        </div>

        {quoteError ? (
          <p className="text-body-sm mt-3 flex items-start gap-2 font-semibold text-orange-600">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {quoteError}
          </p>
        ) : null}
      </div>

      {placeError ? (
        <p className="border-ink/5 text-body-sm flex items-start gap-2 rounded-2xl border bg-white p-4 font-semibold text-orange-600">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {placeError}
        </p>
      ) : null}

      {!descriptionOk && text.length > 0 ? (
        <p className="text-body-sm text-ink-muted">
          Add a little more detail — your runner is buying this without you there.
        </p>
      ) : null}

      <div className="fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] z-20 mx-auto max-w-lg px-5 md:static md:mt-6 md:max-w-none md:px-0">
        <Button
          size="lg"
          className="w-full md:ml-auto md:flex md:w-auto"
          disabled={!ready}
          loading={placing}
          onClick={submit}
        >
          {quote ? `Place errand · ${formatNaira(quote.totalKobo)}` : 'Place errand'}
        </Button>
      </div>
    </div>
  );
}

function ErrandPlaced({
  placed,
  budgetKobo,
  method,
  onAgain,
}: {
  placed: PlacedErrand;
  budgetKobo: number;
  method: PaymentMethod;
  onAgain: () => void;
}) {
  // `status` is reported as the server returned it rather than assumed. An
  // order still at `created` has not been paid for and is invisible to every
  // runner, and saying so is the only honest copy for that state — an errand
  // nobody has been sent on must not read as one on its way.
  const paid = placed.status !== 'created';
  const cash = method === 'cash';

  return (
    <div className="space-y-5">
      <div className="border-ink/5 rounded-2xl border bg-white p-6">
        {/* An emerald tick over an errand that is waiting on payment says the
            opposite of the sentence under it, and the tick is what a customer
            reads first. Paid gets the tick; unpaid gets the clock, in the
            colour the rest of the app uses for something still in flight. */}
        {paid ? (
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Check className="h-6 w-6" />
          </span>
        ) : (
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-orange-50 text-orange-600">
            <Clock className="h-6 w-6" />
          </span>
        )}
        <h2 className="font-display text-display-lg text-ink mt-4 font-bold">
          Errand {placed.ref} placed
        </h2>
        <p className="text-body-sm text-ink-muted mt-2">
          {!paid
            ? 'It is saved and waiting on payment. Nothing has been charged and no runner has been sent yet.'
            : cash
              ? 'A runner is being found now. You pay them the fees and the goods together at the door.'
              : 'A runner is being found now. You will see them on your orders page as soon as one accepts.'}
        </p>

        <dl className="border-ink/5 text-body-sm mt-5 space-y-2 border-t pt-4">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-muted">
              {cash ? 'To pay at the door' : paid ? 'Paid through Errand' : 'Still to pay'}
            </dt>
            <dd className="text-ink font-semibold tabular-nums">{formatNaira(placed.totalKobo)}</dd>
          </div>
          {budgetKobo > 0 ? (
            <div className="flex items-start justify-between gap-3">
              <dt className="text-ink-muted">Of that, for the goods</dt>
              <dd className="text-ink shrink-0 whitespace-nowrap font-semibold tabular-nums">
                up to {formatNaira(budgetKobo)}
              </dd>
            </div>
          ) : null}
        </dl>
        {budgetKobo > 0 ? (
          <p className="text-caption text-ink-muted mt-3">
            Whatever your runner does not spend on the goods comes back to your Errand wallet.
          </p>
        ) : null}
      </div>

      {/* The errand itself, not the list it is at the top of. An unpaid one has
          one thing left to do and the button that does it lives on that page;
          sending the customer to eighteen rows to find it again is a step
          nobody needs. */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href={`/orders/${placed.orderId}` as Route} className="flex-1">
          <Button size="lg" className="w-full">
            {paid ? 'Track this errand' : 'Finish paying'}
          </Button>
        </Link>
        <Button size="lg" variant="outline" className="flex-1" onClick={onAgain}>
          Send another
        </Button>
      </div>
    </div>
  );
}
