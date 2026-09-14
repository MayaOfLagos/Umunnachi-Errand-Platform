/**
 * Where Paystack sends the customer back.
 *
 * One page for both journeys, because from here they are the same thing: a
 * reference that either worked or did not. `payments-verify` checks it with
 * Paystack and applies it through `payments_apply_paystack` — the same
 * idempotent call the webhook makes, so a customer who closes the tab, comes
 * back twice, or whose webhook lands first gets the same answer and is never
 * charged twice.
 *
 * An order payment is what makes the order visible to the vendor. Until this
 * (or the webhook) confirms, the order sits at `created` and no kitchen has
 * seen it — which is the whole point of `created`.
 */
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { CheckCircle2, Clock, TriangleAlert, XCircle } from 'lucide-react';
import { requireUser } from '@errand/api-client/server';
import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';
import { verifyPayment } from '@/app/(customer)/_lib/payment-actions';

export const metadata: Metadata = { title: 'Confirming your payment · Errand' };
export const dynamic = 'force-dynamic';

interface AppliedState {
  purpose?: string;
  order_id?: string;
  order_ref?: string;
  order_status?: string;
  order_moved?: boolean;
  amount_kobo?: number;
  balance_kobo?: number;
  already_captured?: boolean;
  reason?: string;
}

export default async function PaymentReturnPage({
  searchParams,
}: {
  // Paystack sends both `reference` and `trxref`; they carry the same value.
  searchParams: Promise<{ reference?: string; trxref?: string }>;
}) {
  await requireUser();
  const params = await searchParams;
  const reference = (params.reference ?? params.trxref ?? '').trim();

  if (!reference) {
    return (
      <Outcome
        tone="warn"
        title="There is nothing to check"
        body="Paystack did not send a payment reference back with you. If you did pay, it will still land — the confirmation arrives on its own."
        href={'/wallet' as Route}
        cta="Go to your wallet"
      />
    );
  }

  const result = await verifyPayment(reference);

  if (!result.ok) {
    return (
      <Outcome
        tone="warn"
        title="We could not check that payment"
        body={result.message}
        href={'/wallet' as Route}
        cta="Go to your wallet"
      />
    );
  }

  const state = (result.data.state ?? {}) as AppliedState;
  const isOrder = state.purpose === 'order_payment' || Boolean(state.order_id);
  const settled = result.data.status === 'success';
  const pending = result.data.status === 'pending' || result.data.status === 'ongoing';

  if (pending) {
    return (
      <Outcome
        tone="wait"
        title="Still going through"
        body="Paystack has not finished with this payment yet. Give it a moment — you do not need to pay again, and this page is safe to close."
        href={
          isOrder && state.order_id ? (`/orders/${state.order_id}` as Route) : ('/wallet' as Route)
        }
        cta={isOrder ? 'Open the order' : 'Go to your wallet'}
      />
    );
  }

  if (!settled) {
    return (
      <Outcome
        tone="bad"
        title="That payment did not go through"
        body={
          isOrder
            ? 'Nothing has been charged. Your order is saved but has not reached the vendor — open it and try paying again.'
            : 'Nothing has been charged and your balance is unchanged. You can start the top-up again whenever you like.'
        }
        href={
          isOrder && state.order_id ? (`/orders/${state.order_id}` as Route) : ('/wallet' as Route)
        }
        cta={isOrder ? 'Open the order' : 'Back to your wallet'}
      />
    );
  }

  if (state.reason === 'amount_mismatch') {
    return (
      <Outcome
        tone="warn"
        title="That payment does not match the order"
        body="Paystack confirmed a different amount from the one this order was priced at, so we have not sent it to the vendor. Errand has been told and support will sort it out — you have not lost the money."
        href={'/orders' as Route}
        cta="See your orders"
      />
    );
  }

  if (isOrder) {
    return (
      <Outcome
        tone="good"
        title={`Paid${state.order_ref ? ` · ${state.order_ref}` : ''}`}
        body={
          state.order_status === 'created'
            ? 'Your payment is in. We are handing the order to the vendor now.'
            : 'Your payment is in and the vendor has your order. You will get an update as soon as they accept it.'
        }
        href={state.order_id ? (`/orders/${state.order_id}` as Route) : ('/orders' as Route)}
        cta="Track your order"
      />
    );
  }

  return (
    <Outcome
      tone="good"
      title="Money added"
      body={
        state.balance_kobo !== undefined
          ? `Your Errand balance is now ${formatNaira(state.balance_kobo)}.`
          : 'Your Errand balance has been topped up.'
      }
      href={'/wallet' as Route}
      cta="Back to your wallet"
    />
  );
}

/**
 * One answer, in the home screen's live-order language: a rail down the left,
 * an eyebrow that names the state, the headline, the sentence, the way on.
 * The rail is the same vocabulary `ActiveOrderBanner` uses — orange while
 * something is still in flight, emerald when the money is in, ink when nothing
 * is moving — so an order's states read as one thing across the app.
 */
const TONE = {
  good: {
    eyebrow: 'Payment confirmed',
    rail: 'bg-emerald-500',
    ink: 'text-emerald-700',
    tint: 'bg-emerald-50',
    icon: CheckCircle2,
  },
  wait: {
    eyebrow: 'Still checking',
    rail: 'bg-orange-500',
    ink: 'text-orange-600',
    tint: 'bg-orange-50',
    icon: Clock,
  },
  warn: {
    eyebrow: 'Needs a look',
    rail: 'bg-ink',
    ink: 'text-ink-muted',
    tint: 'bg-cream-100',
    icon: TriangleAlert,
  },
  bad: {
    eyebrow: 'Not paid',
    rail: 'bg-ink',
    ink: 'text-ink-muted',
    tint: 'bg-cream-100',
    icon: XCircle,
  },
} as const;

function Outcome({
  tone,
  title,
  body,
  href,
  cta,
}: {
  tone: keyof typeof TONE;
  title: string;
  body: string;
  href: Route;
  cta: string;
}) {
  const t = TONE[tone];

  return (
    <div className="mx-auto max-w-md px-5 pb-24 pt-6 md:px-8 md:pt-16">
      <div className="border-ink/5 relative overflow-hidden rounded-2xl border bg-white py-5 pl-[22px] pr-5">
        <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-1', t.rail)} />
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className={cn('eyebrow', t.ink)}>{t.eyebrow}</p>
            <h1 className="font-display text-display-lg text-ink mt-1 font-bold">{title}</h1>
          </div>
          <IconTile icon={t.icon} size="md" tint={t.tint} iconClass={t.ink} />
        </div>
        <p className="text-body text-ink-muted mt-2">{body}</p>
        <Link href={href} className="mt-5 block">
          <Button className="h-[52px] w-full rounded-2xl text-base">{cta}</Button>
        </Link>
      </div>
    </div>
  );
}
