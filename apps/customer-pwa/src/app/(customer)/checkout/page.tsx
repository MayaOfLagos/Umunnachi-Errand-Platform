'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Check, MapPin, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/drawer';
import { PaymentPicker } from '@/components/payment/payment-picker';
import { TopUpDrawer } from '@/components/payment/top-up-drawer';
import { formatNaira } from '@/lib/format';
import { addresses } from '@/data/user';
import type { PaymentConfig, PaymentMethodId } from '@/lib/payments';
import { cn } from '@/lib/cn';

const orderTotal = 900000;

export default function CheckoutPage() {
  const [addressId, setAddressId] = useState<string>(addresses[0]!.id);
  // Null until the picker has loaded the config and chosen a default it knows
  // the server will accept. The Pay button must refuse a null rather than
  // guessing 'wallet' — guessing is how a customer is sent to a method that is
  // switched off.
  const [payment, setPayment] = useState<PaymentMethodId | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [addressDrawer, setAddressDrawer] = useState(false);
  const [topUp, setTopUp] = useState(false);
  const [placed, setPlaced] = useState(false);

  const address = addresses.find((a) => a.id === addressId) ?? addresses[0]!;
  const shortfall = paymentConfig
    ? Math.max(0, orderTotal - paymentConfig.walletBalanceKobo)
    : 0;

  return (
    <div className="mx-auto max-w-3xl px-5 pb-32 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href="/cart"
          className="grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow-soft md:hidden"
          aria-label="Back"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Checkout
          </p>
          <h1 className="font-display text-2xl font-bold text-ink md:text-3xl">
            Almost there
          </h1>
        </div>
      </div>

      <div className="space-y-5">
        {/* Address */}
        <section className="rounded-xl2 bg-white p-5 shadow-soft">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-sm font-bold uppercase tracking-wide text-ink-muted">
              Deliver to
            </h2>
            <button
              onClick={() => setAddressDrawer(true)}
              className="text-sm font-semibold text-orange-500 hover:text-orange-600"
            >
              Change
            </button>
          </div>
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-orange-50 text-orange-500">
              <MapPin className="h-5 w-5" />
            </span>
            <div>
              <p className="font-display text-base font-bold text-ink">{address.label}</p>
              <p className="text-sm text-ink-muted">{address.line1}</p>
              <p className="text-xs text-ink-muted">
                {address.line2} · {address.village}
              </p>
            </div>
          </div>
        </section>

        {/* Payment — Ekene's slice. The options are read from
            `customer_payment_config`: wallet and card follow `payments.*`, and
            cash appears only while `runner.cash_enabled` is true, which it is
            not by default. Nothing here is hardcoded on or off. */}
        <PaymentPicker
          selected={payment}
          onSelect={setPayment}
          totalKobo={orderTotal}
          onConfig={setPaymentConfig}
          onTopUp={() => setTopUp(true)}
        />

        {/* Summary */}
        <section className="rounded-xl2 bg-white p-5 shadow-soft">
          <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-ink-muted">
            Order summary
          </h2>
          <div className="space-y-2 text-sm">
            <Row label="Subtotal" value="₦8,200" />
            <Row label="Delivery" value="₦600" />
            <Row label="Service fee" value="₦200" />
            <div className="my-2 h-px bg-ink/5" />
            <Row label="Total" value={formatNaira(orderTotal)} strong />
          </div>
        </section>
      </div>

      {/* Sticky place order */}
      <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-lg px-5 md:static md:mt-6 md:max-w-none md:px-0">
        <Button
          size="lg"
          className="w-full md:w-auto md:ml-auto md:flex"
          disabled={!payment}
          onClick={() => setPlaced(true)}
        >
          Place order · {formatNaira(orderTotal)}
        </Button>
      </div>

      {/* Add money — offered with the exact shortfall pre-filled, so a wallet
          that is a few hundred naira short is a two-tap fix rather than a dead
          end at the Pay button. */}
      <TopUpDrawer
        open={topUp}
        onOpenChange={setTopUp}
        minTopUpKobo={paymentConfig?.minTopUpKobo ?? 50000}
        suggestedKobo={shortfall}
      />

      {/* Address drawer */}
      <Drawer
        open={addressDrawer}
        onOpenChange={setAddressDrawer}
        title="Choose delivery address"
        description="Select where the runner should drop off"
      >
        <div className="space-y-2">
          {addresses.map((a) => (
            <button
              key={a.id}
              onClick={() => {
                setAddressId(a.id);
                setAddressDrawer(false);
              }}
              className={cn(
                'flex w-full items-start gap-3 rounded-xl border-2 p-4 text-left transition',
                addressId === a.id
                  ? 'border-orange-500 bg-orange-50/50'
                  : 'border-ink/5 hover:bg-cream-100',
              )}
            >
              <span className="mt-0.5 grid h-9 w-9 place-items-center rounded-lg bg-orange-50 text-orange-500">
                <MapPin className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-ink">{a.label}</p>
                <p className="text-sm text-ink-muted">{a.line1}</p>
                <p className="text-xs text-ink-muted">
                  {a.line2} · {a.village}
                </p>
              </div>
              {addressId === a.id && (
                <Check className="mt-0.5 h-5 w-5 text-orange-500" />
              )}
            </button>
          ))}
          <button className="flex w-full items-center gap-2 rounded-xl border-2 border-dashed border-ink/15 p-4 text-sm font-semibold text-orange-500 hover:border-orange-500 hover:bg-orange-50/30">
            <Plus className="h-4 w-4" /> Add new address
          </button>
        </div>
      </Drawer>

      {/* Order placed drawer */}
      <Drawer open={placed} onOpenChange={setPlaced} hideClose>
        <div className="py-4 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-white shadow-glow">
            <Check className="h-8 w-8" />
          </div>
          <h2 className="mt-4 font-display text-2xl font-bold text-ink">Order placed</h2>
          <p className="mt-2 text-sm text-ink-muted">
            We&apos;re finding a runner near Mama Ngozi Kitchen. You&apos;ll get a live update in
            a moment.
          </p>
          <div className="mt-6 flex gap-3">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setPlaced(false)}
            >
              Keep browsing
            </Button>
            <Link href="/orders/ord_active_1" className="flex-1">
              <Button className="w-full">Track order</Button>
            </Link>
          </div>
        </div>
      </Drawer>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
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
