import type { Route } from 'next';
import Link from 'next/link';
import { BikeIcon, MapIcon, RadioIcon, StoreIcon, UserIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CopyButton } from '@/components/admin/copy-button';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { ErrorState } from '@/components/admin/error-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import type {
  DispatchAttemptRow,
  DispatchOfferRow,
  OrderItemRow,
  OrderRow,
} from '@/components/orders/types';
import { DispatchOutcomeBadge } from '@/components/orders/dispatch-outcome-badge';
import { formatNumber } from '@/lib/format';
import { humanize } from '@/lib/status';

// ---------------------------------------------------------------------------
// Parties
// ---------------------------------------------------------------------------

function PartyRow({
  icon: Icon,
  role,
  name,
  phone,
  href,
  extra,
}: {
  icon: typeof UserIcon;
  role: string;
  name: string | null;
  phone: string | null;
  href: Route | null;
  extra?: string | null;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <Icon className="size-3.5" />
        {role}
      </span>
      {name ? (
        <>
          <UserChip name={name} phone={phone} href={href} />
          <div className="flex flex-wrap items-center gap-1">
            {phone && (
              <Button variant="outline" size="xs" asChild>
                <a href={`tel:${phone}`}>Call</a>
              </Button>
            )}
            {phone && <CopyButton value={phone} label={`Copy ${role.toLowerCase()} phone`} />}
            {extra && <span className="text-muted-foreground text-xs">{extra}</span>}
          </div>
        </>
      ) : (
        <span className="text-muted-foreground text-sm">Nobody assigned</span>
      )}
    </div>
  );
}

export function OrderPartiesCard({ order }: { order: OrderRow }) {
  const needsRunner =
    !order.runner_id &&
    (order.status === 'ready_for_pickup' ||
      order.status === 'runner_offered' ||
      order.status === 'failed_no_runner');

  return (
    <Card>
      <CardHeader>
        <CardTitle>People</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <PartyRow
          icon={UserIcon}
          role="Customer"
          name={order.customer_name}
          phone={order.customer_phone}
          href={order.customer_id ? (`/customers?q=${order.customer_id}` as Route) : null}
        />
        <Separator />
        <PartyRow
          icon={StoreIcon}
          role="Vendor"
          name={order.vendor_name}
          phone={order.vendor_phone}
          href={order.vendor_id ? (`/vendors/${order.vendor_id}` as Route) : null}
        />
        <Separator />
        <PartyRow
          icon={BikeIcon}
          role="Runner"
          name={order.runner_name}
          phone={order.runner_phone}
          href={order.runner_id ? (`/runners/${order.runner_id}` as Route) : null}
          extra={needsRunner ? 'Waiting on dispatch' : null}
        />
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Where it goes
// ---------------------------------------------------------------------------

export function OrderPlaceCard({ order }: { order: OrderRow }) {
  const inProgress =
    order.status === 'runner_accepted' ||
    order.status === 'picked_up' ||
    order.status === 'en_route';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Delivery</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <DetailList columns={1}>
          <DetailItem label="Village">{order.village_name ?? '—'}</DetailItem>
          <DetailItem label="Drop-off" hint={order.dropoff_label ?? undefined}>
            {order.dropoff_address ?? '—'}
          </DetailItem>
          <DetailItem label="Distance">
            {order.distance_meters != null
              ? `${(order.distance_meters / 1000).toFixed(1)} km`
              : '—'}
          </DetailItem>
          <DetailItem label="Estimated time">
            {order.eta_minutes != null ? `${order.eta_minutes} min` : '—'}
          </DetailItem>
          {order.pickup_code && (
            <DetailItem label="Pickup code">
              <span className="font-mono">{order.pickup_code}</span>
            </DetailItem>
          )}
        </DetailList>

        <div className="bg-muted/40 text-muted-foreground flex items-start gap-2 rounded-lg border border-dashed p-3 text-xs">
          <MapIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            {inProgress
              ? 'The live map arrives with Google Maps in M4. Until then, the runner’s position is only in the runner app.'
              : 'The live map arrives with Google Maps in M4.'}
            {order.dropoff_lat != null && order.dropoff_lng != null && (
              <>
                {' '}
                Drop-off sits at {order.dropoff_lat.toFixed(4)}, {order.dropoff_lng.toFixed(4)}.
              </>
            )}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export function OrderItemsCard({
  items,
  order,
  error,
}: {
  items: OrderItemRow[];
  order: OrderRow;
  error?: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Items</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {error ? (
          <div className="p-4">
            <ErrorState variant="inline" title="Couldn't load the items" message={error} />
          </div>
        ) : items.length === 0 ? (
          <p className="text-muted-foreground p-4 text-sm">
            {order.type === 'custom_errand'
              ? 'A custom errand — the instructions are on the timeline rather than as line items.'
              : 'No line items were recorded for this order.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">Items on this order, at the price charged</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-muted-foreground bg-muted/40 text-xs">Item</TableHead>
                  <TableHead className="text-muted-foreground bg-muted/40 text-right text-xs">
                    Qty
                  </TableHead>
                  <TableHead className="text-muted-foreground bg-muted/40 text-right text-xs">
                    Unit price
                  </TableHead>
                  <TableHead className="text-muted-foreground bg-muted/40 text-right text-xs">
                    Subtotal
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <span className="font-medium">{item.name}</span>
                      {item.notes && (
                        <span className="text-muted-foreground block text-xs">{item.notes}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(item.qty)}
                      {item.unit ? ` ${item.unit}` : ''}
                    </TableCell>
                    <TableCell className="text-right">
                      <Money kobo={item.unit_price_kobo} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money kobo={item.subtotal_kobo} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

function MoneyLine({
  label,
  kobo,
  muted = false,
}: {
  label: string;
  kobo: number | null;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className={muted ? 'text-muted-foreground' : undefined}>{label}</span>
      <Money kobo={kobo} />
    </div>
  );
}

export function OrderMoneyCard({ order }: { order: OrderRow }) {
  const refunded = order.refunded_kobo ?? 0;
  const paidWith =
    order.paid_with === 'wallet'
      ? 'Wallet'
      : order.paid_with && order.paid_with !== 'unknown'
        ? humanize(order.paid_with)
        : 'Not recorded';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Money</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <MoneyLine label="Items subtotal" kobo={order.subtotal_kobo} muted />
        <MoneyLine label="Delivery fee" kobo={order.delivery_fee_kobo} muted />
        <MoneyLine label="Service fee" kobo={order.service_fee_kobo} muted />
        {(order.tip_kobo ?? 0) > 0 && <MoneyLine label="Tip" kobo={order.tip_kobo} muted />}
        <Separator className="my-1" />
        <div className="flex items-center justify-between gap-4">
          <span className="font-medium">Total</span>
          <Money kobo={order.total_kobo} className="text-base font-semibold" />
        </div>

        {refunded > 0 && (
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-muted-foreground">Refunded</span>
            <Money kobo={refunded} tone="credit" />
          </div>
        )}

        <Separator className="my-1" />
        <DetailList columns={1}>
          <DetailItem label="Paid with">{paidWith}</DetailItem>
          <DetailItem label="Payment status">
            {order.payment_status ? (
              <StatusBadge kind="payment" value={order.payment_status} />
            ) : order.paid_with === 'wallet' ? (
              <StatusBadge tone="success">Paid from wallet</StatusBadge>
            ) : (
              <span className="text-muted-foreground">No payment recorded</span>
            )}
          </DetailItem>
          {order.payment_intent_id && (
            <DetailItem label="Payment intent">
              <span className="inline-flex items-center gap-1 font-mono text-xs">
                {order.payment_intent_id.slice(0, 8)}…
                <CopyButton value={order.payment_intent_id} label="Copy payment intent id" />
              </span>
            </DetailItem>
          )}
        </DetailList>

        {/* The money trail is the "where did my money go" screen: every wallet,
            platform and debt row for this order with the settlement check run
            live. It is the first thing support should open, so it goes above
            the payments link. */}
        <Button size="sm" className="mt-1 w-full" asChild>
          <Link href={`/orders/${order.id}/money` as Route}>Money trail</Link>
        </Button>
        <Button variant="outline" size="sm" className="w-full" asChild>
          <Link href={`/payments?q=${order.ref ?? ''}` as Route}>Open in payments</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

export function OrderDispatchCard({
  order,
  attempts,
  offers,
  error,
}: {
  order: OrderRow;
  attempts: DispatchAttemptRow[];
  offers: DispatchOfferRow[];
  error?: string;
}) {
  const accepted = offers.filter((o) => o.status === 'accepted').length;
  const declined = offers.filter((o) => o.status === 'declined').length;
  const expired = offers.filter((o) => o.status === 'expired').length;
  const pending = offers.filter((o) => o.status === 'pending').length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Dispatch</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error ? (
          <ErrorState variant="inline" title="Couldn't load dispatch" message={error} />
        ) : attempts.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Dispatch has not run for this order yet. It starts once the vendor marks the order ready
            for pickup.
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {attempts.slice(0, 4).map((attempt) => (
                // Two deliberate lines: the outcome and when, then the attempt's own facts.
                // This column is a third of the page and the one-line version wrapped badly.
                <li key={attempt.id} className="flex flex-col gap-0.5">
                  <span className="flex items-center justify-between gap-2">
                    <DispatchOutcomeBadge outcome={attempt.outcome} />
                    <RelativeTime
                      value={attempt.created_at}
                      className="text-muted-foreground text-xs"
                    />
                  </span>
                  <span className="text-muted-foreground text-xs">
                    Attempt {attempt.attempt_number} · {attempt.radius_km ?? '—'} km ·{' '}
                    {formatNumber(attempt.candidates_count)} nearby ·{' '}
                    {formatNumber(attempt.offers_count)} offer
                    {attempt.offers_count === 1 ? '' : 's'}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground text-xs">
              {formatNumber(offers.length)} offer{offers.length === 1 ? '' : 's'} sent
              {accepted > 0 && ` · ${accepted} accepted`}
              {declined > 0 && ` · ${declined} declined`}
              {expired > 0 && ` · ${expired} expired`}
              {pending > 0 && ` · ${pending} still out`}
            </p>
          </>
        )}

        <Button variant="outline" size="sm" className="w-full" asChild>
          <Link href={`/dispatch?q=${order.ref ?? ''}` as Route}>
            <RadioIcon />
            Open the dispatch monitor
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
