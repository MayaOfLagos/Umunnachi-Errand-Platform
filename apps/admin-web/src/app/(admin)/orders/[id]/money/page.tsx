import type { Metadata } from 'next';
import Link from 'next/link';
import type { Route } from 'next';
import { notFound } from 'next/navigation';
import {
  BanknoteIcon,
  CheckCircle2Icon,
  ReceiptIcon,
  TriangleAlertIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { EmptyState } from '@/components/admin/empty-state';
import { ErrorState } from '@/components/admin/error-state';
import { InfoHint } from '@/components/admin/info-hint';
import { Money } from '@/components/admin/money';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { ledgerSourceLabel } from '@/components/money/ledger-labels';
import { formatNaira } from '@/lib/format';
import { loadOrder } from '@/components/orders/queries';
import { loadOrderMoneyTrail } from './_lib/queries';

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const order = await loadOrder(id);
  return { title: order?.ref ? `#${order.ref} · Money` : 'Order money' };
}

const ROLE_LABEL: Record<string, string> = {
  customer: 'Customer',
  runner: 'Runner',
  vendor: 'Vendor',
  other: 'Other',
};

const DEBT_REASON: Record<string, string> = {
  cash_collected: 'Cash collected at the door',
  earnings_applied: 'Their share of that cash',
  repayment: 'Repaid',
  write_off: 'Written off',
  adjustment: 'Adjustment',
};

/**
 * The money trail for one order: every wallet row, every platform row, every
 * debt row, and the settlement check run live against what is actually written.
 *
 * This is the screen a support agent opens when a rider or a vendor asks where
 * their money went. It is deliberately one page and one round trip — a support
 * call is not the moment to discover that three tabs disagree — and it reads
 * what was written rather than recomputing from today's rates, so an order
 * settled two months ago at a different commission still adds up.
 */
export default async function OrderMoneyPage({ params }: PageProps) {
  const { id } = await params;
  const order = await loadOrder(id);
  if (!order?.id) notFound();

  const { trail, error } = await loadOrderMoneyTrail(order.id);

  const check = trail?.check ?? {};
  const skipped = order.status !== 'delivered';
  const balanced = Boolean(check.balanced);
  const drift = check.drift_kobo ?? 0;

  const components: Array<{ label: string; kobo: number; hint?: string }> = [
    { label: 'Vendor', kobo: check.vendor_net_kobo ?? 0, hint: 'Credited to the vendor wallet' },
    { label: 'Runner', kobo: check.runner_net_kobo ?? 0, hint: 'Fee net of commission' },
    { label: 'Tip', kobo: check.tip_kobo ?? 0, hint: '100% to the rider, always' },
    {
      label: 'Errand',
      kobo: check.platform_take_kobo ?? 0,
      hint: 'Platform ledger for this order',
    },
    {
      label: 'Applied to debt',
      kobo: check.debt_recorded_kobo ?? 0,
      hint: 'Earnings redirected to what the rider owes, not the cash they collected',
    },
    {
      label: 'Shopping budget',
      kobo: check.goods_budget_kobo ?? 0,
      hint: 'A custom errand’s budget: the customer’s money, spent on their behalf, credited to nobody',
    },
  ];

  return (
    <PageShell
      crumbs={[
        { label: 'Overview' },
        { label: 'Live orders', href: '/orders' },
        { label: order.ref ? `#${order.ref}` : 'Order', href: `/orders/${order.id}` },
        { label: 'Money' },
      ]}
    >
      <PageHeader
        backHref={`/orders/${order.id}` as Route}
        backLabel={`Order #${order.ref}`}
        title={
          <span>
            Money trail <span className="font-mono">#{order.ref}</span>
          </span>
        }
        description="Every kobo this order moved, and where it went."
        info={
          <>
            Each row below was written by settlement, not recomputed here. The check adds up what
            the vendor, the rider, Errand and the debt ledger actually received and compares it to
            what the customer was charged — if those two ever differ, settlement is wrong and the
            difference is shown rather than hidden.
          </>
        }
        badge={<StatusBadge kind="order" value={order.status} dot />}
        meta={
          <>
            <span>
              Placed <RelativeTime value={order.placed_at} />
            </span>
            {trail?.order.delivered_at && (
              <span>
                Delivered <RelativeTime value={trail.order.delivered_at} />
              </span>
            )}
            <span>Paid by {trail?.order.payment_method ?? 'wallet'}</span>
          </>
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={`/orders/${order.id}` as Route}>Back to the order</Link>
          </Button>
        }
      />

      {error ? (
        <ErrorState title="Couldn't load the money trail" message={error} />
      ) : !trail ? (
        <ErrorState title="No money trail" message="The order money trail returned nothing." />
      ) : (
        <>
          {skipped ? (
            <Alert>
              <AlertTitle>Not settled yet</AlertTitle>
              <AlertDescription>
                The settlement check only applies to a delivered order. Any rows below were written
                before delivery — a customer&rsquo;s payment, or a refund.
              </AlertDescription>
            </Alert>
          ) : balanced ? (
            <Alert>
              <CheckCircle2Icon className="size-4" />
              <AlertTitle>Settlement balances</AlertTitle>
              <AlertDescription>
                {formatNaira(check.total_kobo ?? 0)} charged,{' '}
                {formatNaira(check.accounted_kobo ?? 0)} accounted for. Every kobo the customer paid
                reached a vendor, a rider, Errand, or the rider&rsquo;s debt.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="destructive">
              <TriangleAlertIcon className="size-4" />
              <AlertTitle>Settlement does not balance — out by {formatNaira(drift)}</AlertTitle>
              <AlertDescription>
                {formatNaira(check.total_kobo ?? 0)} was charged and{' '}
                {formatNaira(check.accounted_kobo ?? 0)} is accounted for. This order needs
                investigating before anything else is done with it.
              </AlertDescription>
            </Alert>
          )}

          <div className="grid items-start gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  The check
                  <InfoHint label="About the settlement check">
                    The invariant every delivered order must satisfy: what the customer was charged
                    equals the vendor&rsquo;s net, plus the rider&rsquo;s net, plus the tip, plus
                    Errand&rsquo;s take, plus anything redirected to debt, plus a custom
                    errand&rsquo;s shopping budget. It reads what was written, not what
                    today&rsquo;s rates would produce.
                  </InfoHint>
                </CardTitle>
                <CardDescription>
                  {skipped ? 'Skipped — this order is not delivered.' : 'Run live, just now.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {components.map((c) => (
                  <div key={c.label} className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      {c.label}
                      {c.hint && <InfoHint label={`About ${c.label}`}>{c.hint}</InfoHint>}
                    </span>
                    <Money kobo={c.kobo} mono />
                  </div>
                ))}
                <Separator className="my-1" />
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">Accounted for</span>
                  <Money kobo={check.accounted_kobo ?? 0} mono className="font-semibold" />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">Customer was charged</span>
                  <Money kobo={check.total_kobo ?? 0} mono className="font-semibold" />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-muted-foreground">Difference</span>
                  <Money kobo={drift} tone={drift === 0 ? 'neutral' : 'debit'} sign mono />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>What was charged</CardTitle>
                <CardDescription>From the order itself</CardDescription>
              </CardHeader>
              <CardContent>
                <DetailList columns={1}>
                  <DetailItem label="Items subtotal">
                    <Money kobo={trail.order.subtotal_kobo} />
                  </DetailItem>
                  <DetailItem label="Delivery fee" hint="What the customer paid for delivery">
                    <Money kobo={trail.order.delivery_fee_kobo} />
                  </DetailItem>
                  <DetailItem label="Runner fee" hint="What the rider is paid for the same ride">
                    <Money kobo={trail.order.runner_fee_kobo} />
                  </DetailItem>
                  <DetailItem label="Service fee">
                    <Money kobo={trail.order.service_fee_kobo} />
                  </DetailItem>
                  <DetailItem label="Tip">
                    <Money kobo={trail.order.tip_kobo} />
                  </DetailItem>
                  <DetailItem label="Total">
                    <span className="font-semibold">
                      <Money kobo={trail.order.total_kobo} />
                    </span>
                  </DetailItem>
                  <DetailItem label="Distance">
                    {trail.order.distance_meters != null
                      ? `${(trail.order.distance_meters / 1000).toFixed(1)} km`
                      : '—'}
                  </DetailItem>
                </DetailList>
              </CardContent>
            </Card>
          </div>

          <LedgerSection
            title="Wallet movements"
            hint="Real people's wallets. A wallet can never go below zero, which is why runner debt is a separate ledger."
            empty="No wallet rows for this order."
            icon={WalletIcon}
            count={trail.wallet_rows.length}
          >
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">When</TableHead>
                  <TableHead className="bg-muted/40">Who</TableHead>
                  <TableHead className="bg-muted/40">Type</TableHead>
                  <TableHead className="bg-muted/40 text-right">Amount</TableHead>
                  <TableHead className="bg-muted/40">Note</TableHead>
                  <TableHead className="bg-muted/40">Idempotency key</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trail.wallet_rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-muted-foreground text-xs">
                      <RelativeTime value={r.created_at} />
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{r.party_name ?? '—'}</div>
                      <div className="text-muted-foreground text-xs">
                        {ROLE_LABEL[r.party_role] ?? r.party_role}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge kind="transactionType" value={r.type} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money
                        kobo={r.direction === '-' ? -r.amount_kobo : r.amount_kobo}
                        tone="auto"
                        sign
                        mono
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-72 text-xs">
                      {r.note ?? '—'}
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs">
                      <span className="inline-flex items-center gap-1">
                        <span className="max-w-40 truncate">{r.idempotency_key ?? '—'}</span>
                        {r.idempotency_key && (
                          <CopyButton value={r.idempotency_key} label="Copy idempotency key" />
                        )}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </LedgerSection>

          <LedgerSection
            title="Errand's ledger"
            hint="What the platform earned on this order, split by lever. A positive row is income; a negative one is money Errand paid out."
            empty="Errand recorded nothing on this order."
            icon={ReceiptIcon}
            count={trail.platform_rows.length}
          >
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">When</TableHead>
                  <TableHead className="bg-muted/40">Lever</TableHead>
                  <TableHead className="bg-muted/40">From</TableHead>
                  <TableHead className="bg-muted/40 text-right">Amount</TableHead>
                  <TableHead className="bg-muted/40">Note</TableHead>
                  <TableHead className="bg-muted/40">Idempotency key</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trail.platform_rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-muted-foreground text-xs">
                      <RelativeTime value={r.created_at} />
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-normal">
                        {ledgerSourceLabel(r.source)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.related_vendor_name ?? r.related_user_name ?? '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Money kobo={r.signed_kobo} tone="auto" sign mono />
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-72 text-xs">
                      {r.note ?? '—'}
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs">
                      <span className="inline-flex items-center gap-1">
                        <span className="max-w-40 truncate">{r.idempotency_key ?? '—'}</span>
                        {r.idempotency_key && (
                          <CopyButton value={r.idempotency_key} label="Copy idempotency key" />
                        )}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </LedgerSection>

          <LedgerSection
            title="Runner debt"
            hint="Only a cash order creates these. The rider holds the customer's money, so they owe Errand the vendor's share and the platform's; their own earnings are applied against it instead of reaching their wallet."
            empty="No debt was created or cleared by this order."
            icon={BanknoteIcon}
            count={trail.debt_rows.length}
          >
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">When</TableHead>
                  <TableHead className="bg-muted/40">Runner</TableHead>
                  <TableHead className="bg-muted/40">Reason</TableHead>
                  <TableHead className="bg-muted/40 text-right">Amount</TableHead>
                  <TableHead className="bg-muted/40 text-right">Owed after</TableHead>
                  <TableHead className="bg-muted/40">Note</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trail.debt_rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-muted-foreground text-xs">
                      <RelativeTime value={r.created_at} />
                    </TableCell>
                    <TableCell className="text-sm">{r.runner_name ?? '—'}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-normal">
                        {DEBT_REASON[r.reason] ?? r.reason}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Money kobo={r.signed_kobo} tone="auto" sign mono />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money kobo={r.balance_after} mono />
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-72 text-xs">
                      {r.note ?? '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </LedgerSection>
        </>
      )}
    </PageShell>
  );
}

function LedgerSection({
  title,
  hint,
  empty,
  icon: Icon,
  count,
  children,
}: {
  title: string;
  hint: string;
  empty: string;
  icon: LucideIcon;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <InfoHint label={`About ${title}`}>{hint}</InfoHint>
        <span className="text-muted-foreground text-xs">
          {count} row{count === 1 ? '' : 's'}
        </span>
      </div>
      {count === 0 ? (
        <EmptyState icon={Icon} title={empty} />
      ) : (
        <div className="bg-card overflow-hidden rounded-xl border">
          <div className="overflow-x-auto">{children}</div>
        </div>
      )}
    </section>
  );
}
