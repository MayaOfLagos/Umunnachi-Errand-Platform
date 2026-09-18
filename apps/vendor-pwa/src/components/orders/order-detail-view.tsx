'use client';

import type { Route } from 'next';
import { PhoneIcon, TruckIcon, TriangleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardMeta, Rows, Well } from '@/components/ahia/surface';
import { Money, PageHeader, KeyValue, KeyValueList } from '@/components/ahia/display';
import { CopyButton, RelativeTime, UserChip } from '@/components/ahia/display-client';
import { StatusBadge } from '@/components/ahia/status-badge';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { humanize } from '@/lib/status';
import { ActionButton } from '@/components/orders/action-button';
import { AcceptCountdown } from '@/components/orders/accept-countdown';
import { CannotFulfilDrawer } from '@/components/orders/cannot-fulfil-drawer';
import { canReject } from '@/components/orders/reject-reasons';
import { advanceOrder, reportIssue, respondToOrder } from '@/app/(vendor)/orders/_lib/actions';
import { CancellationCard } from '@/components/orders/cancellation-card';
import { parseOrderEvents, parseOrderItems, type OrderDetail } from '@/components/orders/types';

export interface OrderDetailViewProps {
  order: OrderDetail;
  /** `vendor_billing_state.fee_pct` — 0-100. Null when billing has not resolved yet. */
  feePct: number | null;
  /** The stall's `cancel-vendor:<order_id>` wallet credit, when a cancellation paid it. */
  cancelCreditKobo?: number | null;
  /** A food stall prepared food; a pharmacy or a shop got the order ready. */
  isKitchen?: boolean;
}

export function OrderDetailView({
  order: o,
  feePct,
  cancelCreditKobo = null,
  isKitchen = true,
}: OrderDetailViewProps) {
  const items = parseOrderItems(o.items);
  const events = parseOrderEvents(o.events);
  const backHref = '/orders' as Route;

  const subtotal = o.subtotal_kobo ?? 0;
  // An order that never arrived is never settled, so it earns no sale. Leaving
  // "You earn ₦10,450" on a cancelled order is money the database does not
  // back; what a cancellation did pay the stall is on the cancellation card,
  // read from the stall's own wallet.
  const settles = !(o.status ?? '').startsWith('cancelled') && o.status !== 'failed_no_runner';
  const earned = settles && feePct != null ? Math.round(subtotal * (1 - feePct / 100)) : null;

  const showRunner =
    o.runner_id ||
    o.status === 'ready_for_pickup' ||
    o.status === 'runner_offered' ||
    o.status === 'runner_accepted' ||
    o.status === 'picked_up' ||
    o.status === 'en_route';

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        backHref={backHref}
        backLabel="Orders"
        title={`Order #${o.ref}`}
        badge={<StatusBadge kind="order" value={o.status} dot />}
        description={o.items_summary ?? undefined}
        meta={
          <>
            <span>
              Placed <RelativeTime value={o.placed_at} />
            </span>
            {o.village_name && <span>{o.village_name}</span>}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {o.status === 'vendor_pending' && <AcceptCountdown deadline={o.accept_deadline_at} />}
            {o.status === 'vendor_pending' && (
              <>
                <ConfirmDialog
                  trigger={
                    <Button type="button" variant="outline">
                      Decline
                    </Button>
                  }
                  variant="destructive"
                  title={`Decline order #${o.ref}?`}
                  description="The customer is told straight away and can order elsewhere."
                  confirmLabel="Decline order"
                  requireReason={{ label: 'Reason', placeholder: 'Out of an item, closing early…' }}
                  onConfirm={(reason) =>
                    respondToOrder({ order_id: o.id ?? '', action: 'decline', reason })
                  }
                  successToast={{ title: 'Order declined' }}
                />
                <ActionButton
                  run={() => respondToOrder({ order_id: o.id ?? '', action: 'accept' })}
                  successTitle="Order accepted"
                >
                  Accept
                </ActionButton>
              </>
            )}
            {o.status === 'vendor_accepted' && (
              <ActionButton
                run={() => advanceOrder({ order_id: o.id ?? '', to: 'preparing' })}
                successTitle="Marked as preparing"
              >
                Start preparing
              </ActionButton>
            )}
            {o.status === 'preparing' && (
              <ActionButton
                run={() => advanceOrder({ order_id: o.id ?? '', to: 'ready_for_pickup' })}
                successTitle="Ready for pickup"
                successDescription="We're finding a runner now."
              >
                Ready for pickup
              </ActionButton>
            )}
            {canReject(o.status) && (
              <CannotFulfilDrawer
                orderId={o.id ?? ''}
                orderRef={o.ref ?? null}
                trigger={
                  <Button type="button" variant="outline">
                    Can&rsquo;t take this order
                  </Button>
                }
              />
            )}
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card as="section">
            <CardHeader>
              <div>
                <CardTitle>Items</CardTitle>
                <CardMeta>
                  {o.items_count ?? items.length} items · {o.units_count ?? '—'} units
                </CardMeta>
              </div>
            </CardHeader>
            <Rows>
              {items.length === 0 ? (
                <p className="text-text-muted text-[13.5px]">No item lines recorded.</p>
              ) : (
                items.map((item) => (
                  <div
                    key={item.id || item.name}
                    className="flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium">
                        {item.qty}× {item.name}
                      </p>
                      {item.notes && (
                        <p className="text-text-muted text-[12.5px]">Note: {item.notes}</p>
                      )}
                    </div>
                    <Money kobo={item.subtotal_kobo} className="shrink-0 font-semibold" />
                  </div>
                ))
              )}
            </Rows>
            <Well className="mt-4 flex flex-col gap-2 text-[13.5px]">
              <div className="flex justify-between">
                <span className="text-text-muted">Subtotal</span>
                <Money kobo={o.subtotal_kobo} />
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">Delivery fee</span>
                <Money kobo={o.delivery_fee_kobo} />
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">Service fee</span>
                <Money kobo={o.service_fee_kobo} />
              </div>
              {(o.tip_kobo ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span className="text-text-muted">Tip</span>
                  <Money kobo={o.tip_kobo} />
                </div>
              )}
              <div className="border-hairline flex justify-between border-t pt-2 font-semibold">
                <span>Total charged</span>
                <Money kobo={o.total_kobo} />
              </div>
              {earned != null && (
                <div className="text-good-ink flex justify-between pt-1 font-semibold">
                  <span>You earn{feePct != null ? ` (after ${feePct}% Errand fee)` : ''}</span>
                  <Money kobo={earned} tone="neutral" className="text-good-ink" />
                </div>
              )}
            </Well>
          </Card>

          <Card as="section">
            <CardHeader>
              <div>
                <CardTitle>Timeline</CardTitle>
                <CardMeta>Every step, oldest first</CardMeta>
              </div>
            </CardHeader>
            {events.length === 0 ? (
              <p className="text-text-muted text-[13.5px]">No events recorded yet.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {events.map((e) => (
                  <li key={e.id} className="flex items-start gap-3">
                    <span aria-hidden className="bg-accent mt-1.5 size-1.5 shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium">{humanize(e.type)}</p>
                      <p className="text-text-muted text-[12.5px]">
                        {actorLabel(e.actor_role, e.actor_name)} ·{' '}
                        <RelativeTime value={e.created_at} />
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card as="section">
            <CardHeader>
              <div>
                <CardTitle>Report a problem</CardTitle>
                <CardMeta>Errand support is notified and can step in</CardMeta>
              </div>
            </CardHeader>
            <ConfirmDialog
              trigger={
                <Button type="button" variant="outline">
                  <TriangleAlertIcon />
                  Report a problem
                </Button>
              }
              title="Report a problem with this order?"
              description="Tell us what's wrong. This is visible to Errand support and kept in the order's activity log."
              confirmLabel="Report problem"
              requireReason={{
                label: 'What happened?',
                placeholder: 'e.g. the customer is unreachable, an item ran out…',
                minLength: 5,
              }}
              onConfirm={(reason) => reportIssue({ order_id: o.id ?? '', note: reason ?? '' })}
              successToast={{
                title: 'Problem reported',
                description: 'Errand support can see this order now.',
              }}
            />
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card as="section">
            <CardTitle>Customer</CardTitle>
            <div className="mt-4 flex items-center justify-between gap-3">
              <UserChip name={o.customer_name} phone={o.customer_phone} />
              {o.customer_phone && (
                <div className="flex gap-1">
                  <Button asChild variant="outline" size="icon-sm" aria-label="Call customer">
                    <a href={`tel:${o.customer_phone}`}>
                      <PhoneIcon />
                    </a>
                  </Button>
                  <CopyButton
                    value={o.customer_phone}
                    label="Copy phone number"
                    toastLabel="Phone number"
                  />
                </div>
              )}
            </div>
            <KeyValueList className="mt-4" columns={2}>
              <KeyValue label="Drop-off">{o.dropoff_label ?? o.dropoff_address ?? '—'}</KeyValue>
              <KeyValue label="Past orders">{o.customer_orders_count ?? 0} with you</KeyValue>
            </KeyValueList>
          </Card>

          {o.pickup_code && (
            <Card as="section" className="text-center">
              <CardTitle>Pickup code</CardTitle>
              <CardMeta>Give this to the runner when they collect the order</CardMeta>
              <p className="mt-4 text-[36px] font-bold tabular-nums tracking-[0.3em]">
                {o.pickup_code}
              </p>
              <CopyButton
                value={o.pickup_code}
                label="Copy pickup code"
                toastLabel="Pickup code"
                variant="outline"
                size="icon-sm"
                className="mx-auto mt-2"
              >
                Copy code
              </CopyButton>
            </Card>
          )}

          {showRunner && (
            <Card as="section">
              <CardHeader>
                <div>
                  <CardTitle>Runner</CardTitle>
                  <CardMeta>{o.runner_vehicle ? humanize(o.runner_vehicle) : 'Delivery'}</CardMeta>
                </div>
                <TruckIcon className="text-text-muted size-5" aria-hidden />
              </CardHeader>
              {o.runner_name ? (
                <div className="flex items-center justify-between gap-3">
                  <UserChip
                    name={o.runner_name}
                    phone={o.runner_phone}
                    secondary={o.runner_plate ?? undefined}
                  />
                  {o.runner_phone && (
                    <Button asChild variant="outline" size="icon-sm" aria-label="Call runner">
                      <a href={`tel:${o.runner_phone}`}>
                        <PhoneIcon />
                      </a>
                    </Button>
                  )}
                </div>
              ) : (
                <p className="text-text-muted text-[13.5px]">Looking for a runner nearby…</p>
              )}
            </Card>
          )}

          <CancellationCard
            order={o}
            events={events}
            creditKobo={cancelCreditKobo}
            isKitchen={isKitchen}
          />

          {o.rating_stars != null && (
            <Card as="section">
              <CardTitle>Rating</CardTitle>
              <div className="mt-2">
                <p className="text-[20px] font-bold">{o.rating_stars} / 5</p>
                {o.rating_comment && (
                  <p className="text-body text-text-muted mt-1">“{o.rating_comment}”</p>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function actorLabel(role: string, name: string | null): string {
  if (name) return name;
  switch (role) {
    case 'system':
      return 'Errand';
    case 'customer':
      return 'Customer';
    case 'runner':
      return 'Runner';
    case 'vendor':
      return 'You';
    case 'admin':
      return 'Errand support';
    default:
      return 'Someone';
  }
}
