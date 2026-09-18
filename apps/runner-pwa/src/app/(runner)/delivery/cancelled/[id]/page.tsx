import { redirect } from 'next/navigation';
import { CircleSlashIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { Card, CardMeta, CardTitle, Row, Rows, Well } from '@/components/oso/surface';
import { PrimaryAction } from '@/components/oso/primary-action';
import { Money, RelativeTime } from '@/components/oso/display';

/**
 * The job ended while the rider was riding to it.
 *
 * `runner_active_delivery` simply stops returning a row when the customer or
 * the stall cancels, and `/delivery` used to read that as "nothing active" and
 * bounce to Today — so a rider halfway to a stall watched their screen empty
 * itself with no explanation. This is the explanation: what was cancelled, who
 * cancelled it, and the one thing to do next.
 *
 * It reads `runner_trips`, not `orders`. The view is `security_invoker` and
 * already scoped to `runner_id = auth.uid()`, so a rider can only ever open
 * their own cancelled job, and the guard below is about state rather than
 * ownership — RLS has already settled who.
 *
 * **The money comes off the rider's own wallet.** Owner decision, 2026-09-17:
 * when a customer (or Errand) cancels a paid order after the rider accepted
 * it, the rider is paid for the trip, as one `earning` credit keyed
 * `cancel-runner:<order_id>`. The page reads that row — `wallet_tx_self_read`
 * scopes it to this rider — and says the amount; nothing is worked out here.
 * No row (the stall turned it down, the rider reported a problem, nothing was
 * paid through Errand, or the order was cancelled before the rule existed)
 * means no money line at all, because nothing reached the wallet. Either way
 * nothing is ever taken off a rider for somebody else's cancel.
 */
export default async function CancelledDeliveryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const sb = await createServerClient();

  const { data: trip } = await sb
    .from('runner_trips')
    .select('order_id, ref, status, outcome, vendor_name, pickup_name, dropoff_label, cancelled_at')
    .eq('order_id', id)
    .maybeSingle();

  // Not theirs, not cancelled, or gone: there is nothing to explain here.
  if (!trip?.order_id || trip.outcome !== 'cancelled') redirect('/');

  // The message the RPC actually sent this rider. Showing it, rather than a
  // sentence written here, means the screen and the notification cannot drift
  // apart — and the runner app has no inbox to send them to instead.
  const { data: note } = await sb
    .from('notification_log')
    .select('payload, created_at')
    .eq('related_order_id', id)
    .eq('template_key', 'order_cancelled')
    .eq('channel', 'in_app')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const body = readBody(note?.payload);
  const line = body ?? whoCancelled(trip.status, trip.vendor_name);

  // What the cancellation paid this rider for the trip, if anything.
  const { data: credit } = await sb
    .from('wallet_transactions')
    .select('amount_kobo, direction')
    .eq('related_order_id', id)
    .eq('idempotency_key', `cancel-runner:${id}`)
    .eq('status', 'completed')
    .maybeSingle();
  const paidKobo =
    credit && credit.direction === '+' && credit.amount_kobo > 0 ? credit.amount_kobo : null;

  return (
    <div className="flex min-h-[calc(100svh-104px)] flex-col justify-between gap-5 py-2">
      <div className="flex flex-1 flex-col justify-center gap-4">
        <Card>
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="bg-stop-wash text-stop-ink grid size-11 shrink-0 place-items-center rounded-[12px]"
            >
              <CircleSlashIcon className="size-[21px]" strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <CardTitle>That order was cancelled</CardTitle>
              <CardMeta>Order {trip.ref}</CardMeta>
            </div>
          </div>

          <p className="text-ink-2 mt-3 text-[15px] leading-relaxed">{line}</p>

          {paidKobo != null && (
            <Well className="mt-3 flex items-center justify-between gap-4">
              <span className="text-ink text-[15px] font-semibold">You were paid for the trip</span>
              <Money
                kobo={paidKobo}
                size="value"
                tone="credit"
                sign={false}
                exact={paidKobo % 100 !== 0}
              />
            </Well>
          )}

          <Rows className="mt-3">
            {trip.pickup_name && <Row label="Pickup" value={trip.pickup_name} />}
            {trip.dropoff_label && <Row label="Drop-off" value={trip.dropoff_label} />}
            {trip.cancelled_at && (
              <Row label="Cancelled" value={<RelativeTime value={trip.cancelled_at} />} />
            )}
          </Rows>
        </Card>

        <p className="text-ink-2 px-1 text-[15px] leading-relaxed">
          {paidKobo != null
            ? 'It is in your wallet now, with nothing taken off it. You are free: go back online and the next job will reach you as normal.'
            : 'You are free. Go back online and the next job will reach you as normal.'}
        </p>
      </div>

      <PrimaryAction href="/">Back to jobs</PrimaryAction>
    </div>
  );
}

/** `runner__notify`'s payload is `{kind, title, body, order_ref, by}`. */
function readBody(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const body = (payload as Record<string, unknown>).body;
  return typeof body === 'string' && body.trim() ? body : null;
}

function whoCancelled(status: string | null, vendorName: string | null): string {
  switch (status) {
    case 'cancelled_by_customer':
      return 'The customer cancelled this order. You are free to take another.';
    case 'cancelled_by_vendor':
      return `${vendorName ?? 'The stall'} could not fulfil this order. You are free to take another.`;
    case 'cancelled_by_admin':
      return 'Errand support cancelled this order. You are free to take another.';
    default:
      return 'This order is no longer live. You are free to take another.';
  }
}
