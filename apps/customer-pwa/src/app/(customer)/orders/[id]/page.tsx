import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import { AlertTriangle, ChevronLeft, MapPin, MessageCircle, Phone } from 'lucide-react';
import { requireUser } from '@errand/api-client/server';
import { TrackingMap } from '@/components/tracking-map';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { getOrder, getTipSettings, type OrderDetailRow } from '@/lib/orders';
import { getPublicSettings } from '@/lib/catalogue/queries';
import { noRiderMoney, orderTitle, stageMeta } from '@/lib/order-display';
import {
  canDispute,
  cancelledBy,
  disputeMsLeft,
  disputeWindowHours,
  isCancellable,
  reasonLabel,
  windowLeftLabel,
} from '@/lib/order-care';
import { getCancelPreview } from '@/lib/cancel-preview';
import { formatDateTime, formatDistance, formatEta, formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';
import { railClass, stageProgress, stageTextClass } from '../_lib/stage-visuals';
import { MoneyBreakdown } from './_components/money-breakdown';
import { OrderTimeline } from './_components/order-timeline';
import { RateAndTip } from './_components/rate-and-tip';
import { OrderLive } from './_components/order-live';
import { FinishPaying } from './_components/finish-paying';
import { CancelOrder } from './_components/cancel-order';
import { DisputeOrder } from './_components/dispute-order';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOrder(id);
  return { title: order ? `Order #${order.ref} · Errand` : 'Order · Errand' };
}

/**
 * One order, tracked.
 *
 * The screen a customer looks at most while their money is in flight, so it
 * speaks the home banner's language and nothing else's: the rail card is the
 * header, the timeline under it is the same rail stood on its end, and orange
 * appears only where something is actually happening or where there is one
 * thing to tap.
 *
 * The bar at the top is `sticky`, which it could not be until `<main>` stopped
 * being a scroll container (Phase 2's finding, fixed on `main`). Scrolled to
 * the receipt at the bottom of a long order, the customer still knows which
 * order they are in and how far off it is.
 */
export default async function TrackOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dispute?: string }>;
}) {
  const { id } = await params;
  const { dispute } = await searchParams;
  await requireUser(`/login?next=/orders/${id}`);

  const [order, tips, settings] = await Promise.all([
    getOrder(id),
    getTipSettings(),
    getPublicSettings(),
  ]);
  // RLS, not a 403: an order that is not yours does not come back at all, and
  // "not found" is the honest answer to a uuid somebody guessed.
  if (!order) notFound();

  const isErrand = order.type === 'custom_errand';
  const meta = stageMeta(order.stage, order.type);
  const live = meta.live;
  const showMap = order.is_active && order.stage !== 'awaiting_payment';

  // The two care paths. Both are offered off `status` rather than `stage`,
  // because `stage` folds `runner_accepted` (still cancellable) in with
  // `picked_up` (not) and the whole rule lives between them. The server
  // decides either way; this is only what the page offers.
  const cancellable = isCancellable(order.status);
  // What cancelling would pay, and to whom: the server's split, asked only when
  // the way out is offered at all. No preview (an error) means no drawer rather
  // than a drawer quoting a number nobody decided.
  const cancelPreview = cancellable ? await getCancelPreview(order.id) : null;
  const windowHours = disputeWindowHours(settings);
  const msLeft = disputeMsLeft(order.delivered_at, windowHours);
  const disputable = canDispute(order, windowHours);

  return (
    <div className="pb-4">
      <OrderLive orderId={order.id} isActive={order.is_active} />

      <div className="bg-cream/90 sticky top-0 z-30 backdrop-blur-lg">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-2.5 md:px-8 md:py-4">
          <Link
            href={'/orders' as Route}
            aria-label="Back to your orders"
            className="border-ink/10 text-ink-soft grid h-10 w-10 shrink-0 place-items-center rounded-full border bg-white transition active:scale-95"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
          </Link>
          <p className="font-display text-body text-ink min-w-0 flex-1 truncate font-semibold">
            {orderTitle(order)}
          </p>
          {live && order.eta_minutes != null && (
            <span className="text-caption inline-flex shrink-0 items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-1 font-bold tabular-nums text-orange-700">
              <span className="animate-pulse-soft h-1.5 w-1.5 rounded-full bg-orange-500" />
              {formatEta(order.eta_minutes)}
            </span>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-3xl space-y-4 px-5 pt-1 md:px-8 md:pt-2">
        <OrderHeader order={order} />

        {showMap && (
          <div className="border-ink/5 overflow-hidden rounded-2xl border bg-white">
            <div className="h-44 md:h-56">
              <TrackingMap
                fromLabel={isErrand ? 'Pickup' : orderTitle(order)}
                toLabel={order.dropoff_label ?? order.dropoff_address_line1 ?? 'Your address'}
              />
            </div>
          </div>
        )}

        {/* The rider ---------------------------------------------------- */}
        {order.runner_name && (
          <section className="rounded-xl2 border-ink/5 border bg-white p-4 md:p-5">
            <div className="flex items-center gap-3.5">
              <Avatar name={order.runner_name} size="lg" />
              <div className="min-w-0 flex-1">
                {/* `is_active` is false for a disputed order and for one
                    nobody ever collected, and "Delivered by" over a rider who
                    delivered nothing is the screen telling the customer their
                    order arrived. Only `delivered` says delivered. */}
                <p className="eyebrow text-ink-muted">
                  {order.stage === 'delivered' ? 'Delivered by' : 'Your rider'}
                </p>
                <p className="font-display text-display-md text-ink mt-0.5 font-bold">
                  {order.runner_name}
                </p>
                <p className="text-body-sm text-ink-muted mt-0.5 truncate tabular-nums">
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

            {/* Ink and white, not orange: the rail and the timeline are
                already saying what is live, and a screen with two loud
                things has none. */}
            {order.is_active && order.runner_phone && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <a href={`tel:${order.runner_phone}`} className="contents">
                  {/* `text-white` twice, and the second one is not a typo.
                      `cn` is tailwind-merge, which reads the app's custom
                      `text-body` as a COLOUR — it cannot know otherwise — and
                      drops the variant's `text-white` for it, so this button
                      renders ink on ink: a black slab where the word "Call"
                      should be, on the control that phones the rider carrying
                      your food. 06-REQUESTS asks for the one-file fix in
                      `packages/ui/src/cn.ts`; this class survives it. */}
                  <Button
                    variant="dark"
                    leftIcon={<Phone className="h-4 w-4" />}
                    className="w-full text-white"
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
                  <p className="eyebrow text-ink-muted">
                    {order.type === 'custom_errand' ? 'Handover code' : 'Pickup code'}
                  </p>
                  <p className="text-body-sm text-ink-muted mt-0.5">
                    {order.type === 'custom_errand'
                      ? 'Your rider checks this when handing over your items'
                      : 'The stall checks this with your rider at the counter'}
                  </p>
                </div>
                <span className="font-display text-display-lg text-ink shrink-0 font-bold tabular-nums tracking-widest">
                  {order.pickup_code}
                </span>
              </div>
            )}
          </section>
        )}

        <OrderTimeline order={order} />

        {cancellable && cancelPreview && (
          <CancelOrder
            orderId={order.id}
            orderRef={order.ref}
            preview={cancelPreview}
            context={{
              type: order.type,
              status: order.status,
              vendorName: order.vendor_name,
              vendorCategory: order.vendor_category,
              runnerName: order.runner_name,
              paidWith: order.paid_with,
            }}
          />
        )}

        {/* Where it went ------------------------------------------------ */}
        <section className="rounded-xl2 border-ink/5 border bg-white p-5">
          <div className="flex items-start gap-3">
            <span className="bg-cream-100 grid h-9 w-9 shrink-0 place-items-center rounded-full text-emerald-600">
              <MapPin className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="eyebrow text-ink-muted">
                {order.stage === 'delivered'
                  ? 'Delivered to'
                  : order.is_active
                    ? 'Delivering to'
                    : 'Delivery address'}
              </p>
              <p className="font-display text-display-sm text-ink mt-0.5 font-semibold">
                {order.dropoff_label ?? 'Dropoff'}
              </p>
              <p className="text-body-sm text-ink-muted">{order.dropoff_address}</p>
              {order.distance_meters != null && (
                <p className="text-caption text-ink-faint mt-1 tabular-nums">
                  {formatDistance(order.distance_meters)} from{' '}
                  {order.type === 'custom_errand' ? 'the pickup point' : 'the stall'}
                </p>
              )}
            </div>
          </div>
          {(order.notes_for_vendor || order.notes_for_runner) && (
            <div className="border-ink/5 mt-4 space-y-2 border-t pt-3">
              {order.notes_for_vendor && (
                <p className="text-body-sm text-ink-muted">
                  <span className="text-ink-soft font-semibold">For the stall:</span>{' '}
                  {order.notes_for_vendor}
                </p>
              )}
              {order.notes_for_runner && (
                <p className="text-body-sm text-ink-muted">
                  <span className="text-ink-soft font-semibold">For the rider:</span>{' '}
                  {order.notes_for_runner}
                </p>
              )}
            </div>
          )}
        </section>

        <MoneyBreakdown order={order} />

        {order.stage === 'delivered' && (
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
            defaultTipKobo={tips.defaultKobo}
            maxTipKobo={tips.maxKobo}
          />
        )}

        {disputable && (
          <DisputeOrder
            orderId={order.id}
            windowLeft={windowLeftLabel(msLeft ?? 0)}
            autoOpen={dispute === '1'}
          />
        )}

        {order.stage === 'disputed' && (
          <section className="rounded-xl2 border-ink/5 flex items-start gap-3 border bg-white p-5">
            <span className="bg-cream-100 text-ink grid h-9 w-9 shrink-0 place-items-center rounded-full">
              <AlertTriangle className="h-4 w-4" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="font-display text-display-md text-ink font-bold">
                We are looking at this one
              </p>
              <p className="text-body-sm text-ink-muted mt-0.5">
                Our team has this order open. You do not need to do anything — we will be in touch
                on the number on your account.
              </p>
              {/* What happens next, in the order it happens. A dispute that
                  says only "under review" leaves the one question a customer
                  actually has — do I get my money back, and from whom —
                  answered nowhere on the page. */}
              <p className="text-body-sm text-ink-muted mt-2">
                Someone reads what you sent, checks it against the order and the rider&apos;s
                record, and decides what is fair. If money is owed back it goes to your Errand
                wallet, where you can spend it or ask for it out.
              </p>
              <Link
                href={`/support?order=${order.ref}` as Route}
                className="text-body-sm mt-3 inline-flex font-semibold text-orange-600 hover:text-orange-700"
              >
                Message support about this order
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/**
 * The rail card, as the page's header.
 *
 * Everything the banner on home carries, with the room to say it properly: the
 * stage as an eyebrow, the stall as the title, the reference and the money as
 * one quiet line, and then whichever of the ETA, the blurb or the cancellation
 * reason is the true thing to say next.
 *
 * `created` means the money has not settled. `vendor_orders_queue` ends
 * `where o.status <> 'created'`, so no kitchen has seen this and nobody is
 * cooking. Saying "confirmed" here would be a lie the customer discovers when
 * nothing arrives — so the unpaid order keeps its own wording, its ink rail,
 * and the one orange thing on the screen: the way out.
 */
function OrderHeader({ order }: { order: OrderDetailRow }) {
  const meta = stageMeta(order.stage, order.type);
  const unpaid = order.stage === 'awaiting_payment';
  const progress = stageProgress(order.stage);
  const stamp = order.delivered_at ?? order.cancelled_at;
  // `stage` says only "cancelled". Who cancelled is the first thing a customer
  // wants to know when they open one, and the refund that came with it is the
  // second, so both are said here rather than left to the timeline.
  const ended = cancelledBy(order.status, order.cancel_reason);
  // Dispatch gave up. The heading says no rider could be found, and the line
  // under it says where the money is, read from the order's refund rows.
  const noRider = order.stage === 'no_rider' ? noRiderMoney(order) : null;

  return (
    <section className="rounded-xl2 border-ink/5 relative overflow-hidden border bg-white py-4 pl-5 pr-4">
      <span
        aria-hidden="true"
        className={cn('absolute inset-y-0 left-0 w-1', railClass(order.stage))}
      />

      <div className="flex items-start justify-between gap-3">
        <p className={cn('eyebrow', stageTextClass(order.stage))}>
          {unpaid ? 'Waiting on payment' : (ended?.label ?? meta.label)}
        </p>
        {stamp && (
          <span className="text-caption text-ink-faint shrink-0 tabular-nums">
            {formatDateTime(stamp)}
          </span>
        )}
      </div>

      <h1 className="font-display text-display-lg text-ink md:text-display-lg-lg mt-1 font-bold">
        <span className="[overflow-wrap:anywhere]">{orderTitle(order)}</span>
      </h1>
      <p className="text-body-sm text-ink-muted mt-0.5 tabular-nums">
        #{order.ref}
        {order.units_count > 0 &&
          ` · ${order.units_count} ${order.units_count === 1 ? 'item' : 'items'}`}{' '}
        · {formatNaira(order.total_kobo)}
      </p>

      {unpaid ? (
        <>
          <p className="text-body text-ink-soft mt-3">
            {order.type === 'custom_errand'
              ? 'No rider can take this errand on yet.'
              : `${orderTitle(order)} has not seen this order and nobody has started on it.`}{' '}
            It is held here, exactly as you built it, until the payment of{' '}
            <span className="font-semibold tabular-nums">{formatNaira(order.total_kobo)}</span> goes
            through. Unpaid orders are cancelled automatically after 30 minutes.
          </p>
          <p className="text-body-sm text-ink-muted mt-2">
            If you were taken to your bank and came back without finishing, nothing has been
            charged.
          </p>
          <FinishPaying orderId={order.id} totalKobo={order.total_kobo} />
        </>
      ) : meta.live && order.eta_minutes != null ? (
        <div className="mt-4">
          <p className="eyebrow text-ink-muted">Arriving in</p>
          <p className="font-display text-display-xl text-ink md:text-display-xl-lg mt-0.5 font-bold tabular-nums">
            {formatEta(order.eta_minutes)}
          </p>
        </div>
      ) : (
        <p className="text-body text-ink-muted mt-3">{ended ? ended.blurb : meta.blurb}</p>
      )}

      {/* Outside the branch above, because money coming back is not only a
          cancellation's news. An order nobody would ride for ends
          `failed_no_runner`, which `cancelledBy` does not answer for, so the
          ₦13,000 the seed refunded on E14030 was stated by the receipt at the
          bottom of the page and nowhere near the heading that says what
          happened. A dispute resolved in the customer's favour is the same
          shape on a delivered order. The no-rider order gets its own line
          (`noRiderMoney`): the refund is automatic there, so the page says
          whether it actually landed, and says so when it has not. */}
      {noRider ? (
        <>
          <p
            className={cn(
              'text-body mt-1 font-semibold tabular-nums',
              noRider.kind === 'back' ? 'text-emerald-700' : 'text-ink-soft',
            )}
          >
            {noRider.text}
          </p>
          {noRider.kind === 'owed' && (
            <Link
              href={`/support?order=${order.ref}` as Route}
              className="text-body-sm mt-2 inline-flex font-semibold text-orange-600 hover:text-orange-700"
            >
              Message support about this order
            </Link>
          )}
        </>
      ) : (
        order.refunded_kobo > 0 && (
          <p className="text-body mt-1 font-semibold tabular-nums text-emerald-700">
            {ended?.refundIsFull
              ? `Refunded in full — ${formatNaira(order.refunded_kobo)} is back in your Errand wallet.`
              : `${formatNaira(order.refunded_kobo)} is back in your Errand wallet.`}
          </p>
        )
      )}

      {/* `cancel_reason` is the token the RPC was given (`changed_mind`), not
          a sentence. Quoting the customer's own reason back at them in
          snake_case is the sort of thing that makes an app feel like a form.
          Not on a no-rider order: dispatch writes its own internal line there
          ("No runner accepted within radius expansion"), and the heading
          already says, in the customer's words, that no rider could be found. */}
      {order.cancel_reason && !noRider && (
        <p className="text-body-sm text-ink-muted mt-2 italic">
          “{reasonLabel(order.cancel_reason)}”
        </p>
      )}

      {progress > 0 && (
        <div className="bg-cream-200 mt-4 h-1 overflow-hidden rounded-full">
          <div
            className="h-full rounded-full bg-orange-500"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      )}
    </section>
  );
}
