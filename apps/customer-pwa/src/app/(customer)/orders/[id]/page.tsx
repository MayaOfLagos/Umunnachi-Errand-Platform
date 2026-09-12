import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  MapPin,
  MessageCircle,
  Phone,
  Wallet,
  X,
} from 'lucide-react';
import { requireUser } from '@errand/api-client/server';
import { TrackingMap } from '@/components/tracking-map';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getOrder, getTipSettings, type OrderDetailRow } from '@/lib/orders';
import { buildTimeline, orderTitle, stageMeta } from '@/lib/order-display';
import {
  formatDateTime,
  formatEta,
  formatNaira,
  formatRelativeTime,
  formatTime,
} from '@/lib/format';
import { cn } from '@/lib/cn';
import { MoneyBreakdown } from './_components/money-breakdown';
import { RateAndTip } from './_components/rate-and-tip';
import { OrderLive } from './_components/order-live';
import { FinishPaying } from './_components/finish-paying';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOrder(id);
  return { title: order ? `Order #${order.ref} · Errand` : 'Order · Errand' };
}

export default async function TrackOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/login?next=/orders/${id}`);

  const [order, tips] = await Promise.all([getOrder(id), getTipSettings()]);
  // RLS, not a 403: an order that is not yours does not come back at all, and
  // "not found" is the honest answer to a uuid somebody guessed.
  if (!order) notFound();

  const meta = stageMeta(order.stage);
  const timeline = buildTimeline(order);
  const stamp = order.delivered_at
    ? formatDateTime(order.delivered_at)
    : order.cancelled_at
      ? formatDateTime(order.cancelled_at)
      : null;
  const showMap = order.is_active && order.stage !== 'awaiting_payment';

  return (
    <div className="pb-16">
      <OrderLive orderId={order.id} isActive={order.is_active} />

      {showMap ? (
        <div className="relative h-64 md:h-80">
          <TrackingMap
            fromLabel={orderTitle(order)}
            toLabel={order.dropoff_label ?? order.dropoff_address_line1 ?? 'Your address'}
          />
          <div className="absolute left-5 right-5 top-4 md:left-8 md:right-8 md:top-6">
            <BackLink />
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-6">
          <BackLink />
        </div>
      )}

      <div
        className={cn(
          'mx-auto max-w-3xl space-y-4 px-5 md:px-8',
          showMap ? 'relative -mt-8' : 'mt-4',
        )}
      >
        {/* ---------------------------------------------------------------
            One loud thing at the top, and it is whatever is true right now.
           --------------------------------------------------------------- */}
        {order.stage === 'awaiting_payment' ? (
          <AwaitingPayment order={order} />
        ) : order.stage === 'delivering' ? (
          <div className="rounded-xl2 shadow-float bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-ink-muted text-xs font-semibold uppercase tracking-wide">
                  {order.eta_minutes ? 'Arriving in' : 'On the way'}
                </p>
                <p className="font-display text-ink mt-0.5 text-3xl font-bold">
                  {order.eta_minutes ? formatEta(order.eta_minutes) : 'Almost there'}
                </p>
              </div>
              <Badge tone="orange">
                <span className="animate-pulse-soft mr-1 inline-block h-1.5 w-1.5 rounded-full bg-orange-500" />
                Live
              </Badge>
            </div>
          </div>
        ) : (
          <div className="rounded-xl2 shadow-soft bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-ink text-lg font-bold">{meta.label}</p>
                <p className="text-ink-muted mt-0.5 text-sm">{meta.blurb}</p>
                {order.cancel_reason && (
                  <p className="text-ink-muted mt-1.5 text-sm italic">“{order.cancel_reason}”</p>
                )}
              </div>
              {/* The heading beside this already says what state the order is
                  in; repeating it in a badge is noise. WHEN it happened is not. */}
              {stamp ? (
                <span className="text-ink-faint shrink-0 pt-1 text-xs">{stamp}</span>
              ) : (
                <Badge tone={meta.tone}>
                  {meta.live && (
                    <span className="animate-pulse-soft mr-1 inline-block h-1.5 w-1.5 rounded-full bg-orange-500" />
                  )}
                  {meta.label}
                </Badge>
              )}
            </div>
          </div>
        )}

        {/* Runner ------------------------------------------------------- */}
        {order.runner_name && (
          <div className="rounded-xl2 shadow-soft bg-white p-4 md:p-5">
            <div className="flex items-center gap-4">
              <Avatar name={order.runner_name} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-ink-muted text-xs font-semibold uppercase tracking-wide">
                  {order.is_active ? 'Your rider' : 'Delivered by'}
                </p>
                <p className="font-display text-ink text-base font-bold">{order.runner_name}</p>
                <p className="text-ink-muted mt-0.5 truncate text-xs">
                  {[
                    order.runner_plate,
                    order.runner_rating ? `${Number(order.runner_rating).toFixed(1)} stars` : null,
                    order.runner_trips ? `${order.runner_trips} trips` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </div>

            {order.is_active && order.runner_phone && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <a href={`tel:${order.runner_phone}`} className="contents">
                  <Button
                    variant="secondary"
                    leftIcon={<Phone className="h-4 w-4" />}
                    className="w-full"
                  >
                    Call
                  </Button>
                </a>
                <a href={`sms:${order.runner_phone}`} className="contents">
                  <Button
                    variant="outline"
                    leftIcon={<MessageCircle className="h-4 w-4" />}
                    className="w-full"
                  >
                    Text
                  </Button>
                </a>
              </div>
            )}

            {order.pickup_code && (
              <div className="bg-cream-100 mt-4 flex items-center justify-between gap-3 rounded-xl p-3">
                <div className="min-w-0">
                  <p className="text-ink-muted text-[11px] font-semibold uppercase tracking-wider">
                    Pickup code
                  </p>
                  <p className="text-ink-muted mt-0.5 text-xs">
                    The vendor checks this with your rider at the counter
                  </p>
                </div>
                <span className="font-display text-ink shrink-0 text-2xl font-bold tracking-widest">
                  {order.pickup_code}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Timeline ----------------------------------------------------- */}
        <div className="rounded-xl2 shadow-soft bg-white p-5">
          <h2 className="font-display text-ink mb-4 text-base font-bold">Progress</h2>
          <ol className="relative">
            {timeline.map((step, i) => (
              <li key={step.key} className="flex gap-3 pb-4 last:pb-0">
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      'grid h-7 w-7 shrink-0 place-items-center rounded-full ring-4 ring-white',
                      step.state === 'done' && 'bg-emerald-500 text-white',
                      step.state === 'active' && 'bg-orange-500 text-white',
                      step.state === 'upcoming' && 'bg-cream-200 text-ink-faint',
                      step.state === 'problem' && 'bg-ink text-white',
                    )}
                  >
                    {step.state === 'done' ? (
                      <Check className="h-4 w-4" />
                    ) : step.state === 'problem' ? (
                      <X className="h-4 w-4" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-current" />
                    )}
                  </span>
                  {i < timeline.length - 1 && (
                    <span
                      className={cn(
                        'mt-1 w-0.5 flex-1',
                        step.state === 'done' || step.state === 'problem'
                          ? 'bg-emerald-500'
                          : 'bg-cream-200',
                      )}
                      style={{ minHeight: '28px' }}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p
                      className={cn(
                        'text-sm font-semibold',
                        step.state === 'upcoming' ? 'text-ink-faint' : 'text-ink',
                      )}
                    >
                      {step.label}
                    </p>
                    {step.at && (
                      <time
                        dateTime={step.at}
                        className="text-ink-faint text-xs"
                        suppressHydrationWarning
                      >
                        {formatTime(step.at)}
                      </time>
                    )}
                  </div>
                  {step.sub && (
                    <p
                      className={cn(
                        'text-xs',
                        step.state === 'upcoming' ? 'text-ink-faint' : 'text-ink-muted',
                      )}
                    >
                      {step.sub}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
          <p className="text-ink-faint mt-1 text-xs">
            Placed {formatRelativeTime(order.placed_at)}
          </p>
        </div>

        {/* Where it went ------------------------------------------------ */}
        <div className="rounded-xl2 shadow-soft bg-white p-5">
          <div className="flex items-start gap-3">
            <span className="bg-cream-100 grid h-9 w-9 shrink-0 place-items-center rounded-full text-emerald-600">
              <MapPin className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-ink-muted text-xs font-semibold uppercase tracking-wide">
                {order.is_active ? 'Delivering to' : 'Delivered to'}
              </p>
              <p className="text-ink mt-0.5 font-semibold">{order.dropoff_label ?? 'Dropoff'}</p>
              <p className="text-ink-muted text-sm">{order.dropoff_address}</p>
              {order.distance_meters != null && (
                <p className="text-ink-faint mt-1 text-xs">
                  {(order.distance_meters / 1000).toFixed(1)} km from the vendor
                </p>
              )}
            </div>
          </div>
          {(order.notes_for_vendor || order.notes_for_runner) && (
            <div className="border-ink/5 mt-4 space-y-2 border-t pt-3">
              {order.notes_for_vendor && (
                <p className="text-ink-muted text-sm">
                  <span className="text-ink-soft font-semibold">For the vendor:</span>{' '}
                  {order.notes_for_vendor}
                </p>
              )}
              {order.notes_for_runner && (
                <p className="text-ink-muted text-sm">
                  <span className="text-ink-soft font-semibold">For the rider:</span>{' '}
                  {order.notes_for_runner}
                </p>
              )}
            </div>
          )}
        </div>

        {/* The money ---------------------------------------------------- */}
        <MoneyBreakdown order={order} />

        {/* Rate and tip ------------------------------------------------- */}
        {order.stage === 'delivered' && (
          <div>
            <RateAndTip
              orderId={order.id}
              runnerName={order.runner_name}
              vendorName={order.vendor_name}
              canRate={order.can_rate}
              canTip={order.can_tip}
              ratingStars={order.rating_stars}
              ratingTags={order.rating_tags}
              ratingComment={order.rating_comment}
              tipPaidKobo={order.tip_paid_kobo}
              presetsKobo={tips.presetsKobo}
              maxTipKobo={tips.maxKobo}
            />
          </div>
        )}

        {order.stage === 'disputed' && (
          <div className="rounded-xl2 shadow-soft flex items-start gap-3 bg-white p-5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-orange-50 text-orange-600">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-ink text-base font-bold">
                We are looking at this one
              </p>
              <p className="text-ink-muted mt-0.5 text-sm">
                Our team has this order open. You do not need to do anything — we will be in touch
                on {'the number on your account'}.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href={'/orders' as Route}
      className="text-ink shadow-float grid h-11 w-11 place-items-center rounded-full bg-white"
      aria-label="Back to your orders"
    >
      <ChevronLeft className="h-4 w-4" />
    </Link>
  );
}

/**
 * `created` means the money has not settled. `vendor_orders_queue` ends
 * `where o.status <> 'created'`, so no kitchen has seen this and nobody is
 * cooking. Saying "confirmed" here would be a lie the customer discovers when
 * nothing arrives.
 */
function AwaitingPayment({ order }: { order: OrderDetailRow }) {
  return (
    <div className="rounded-xl2 border border-orange-200 bg-orange-50 p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-orange-600">
          <Wallet className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="font-display text-ink text-lg font-bold">Not paid for yet</p>
          <p className="text-ink-soft mt-1 text-sm">
            {orderTitle(order)} has not seen this order and nobody has started on it. It is held
            here, exactly as you built it, until the payment of{' '}
            <span className="font-semibold">{formatNaira(order.total_kobo)}</span> goes through.
          </p>
          <p className="text-ink-muted mt-2 text-xs">
            If you were taken to your bank and came back without finishing, nothing has been
            charged.
          </p>
          <FinishPaying orderId={order.id} totalKobo={order.total_kobo} />
        </div>
      </div>
    </div>
  );
}
