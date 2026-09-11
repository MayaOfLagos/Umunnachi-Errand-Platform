import Link from 'next/link';
import type { Route } from 'next';
import { CoinsIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { EmptyState } from '@/components/admin/empty-state';
import { InfoHint } from '@/components/admin/info-hint';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatPct } from '@/components/money/ledger-labels';
import { formatNumber } from '@/lib/format';
import type { RunnerMoneyRow, RunnerTripRow, RunnerWalletSummaryRow } from '../_lib/queries';

export interface RunnerEarningsTabProps {
  money: RunnerMoneyRow | null;
  wallet: RunnerWalletSummaryRow | null;
  trips: RunnerTripRow[];
}

/**
 * The two sides of this rider's money in one place: what they earned, and what
 * Errand earned from them. They are deliberately adjacent — an admin asked
 * "is this rider worth keeping" needs both numbers, and the second one is the
 * one no screen in this platform could answer before this build.
 */
export function RunnerEarningsTab({ money, wallet, trips }: RunnerEarningsTabProps) {
  if (!money) {
    return (
      <EmptyState
        icon={CoinsIcon}
        title="No earnings data"
        description="admin_runner_money did not return a row for this rider."
      />
    );
  }

  const recent = trips.filter((t) => t.status === 'delivered').slice(0, 12);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              What the rider earned
              <InfoHint label="About rider earnings">
                Delivery fees net of commission, plus tips in full. Errand never takes a share of a
                tip, at any tier.
              </InfoHint>
            </CardTitle>
            <CardDescription>{formatNumber(money.delivered_trips)} delivered trips</CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList columns={2}>
              <DetailItem label="Wallet balance">
                <span className="text-base font-semibold">
                  <Money kobo={money.wallet_balance_kobo} />
                </span>
              </DetailItem>
              <DetailItem label="All-time earnings">
                <Money kobo={wallet?.earnings_all_time_kobo ?? money.earned_kobo} />
              </DetailItem>
              <DetailItem label="Delivery fees" hint="Gross, before commission">
                <Money kobo={money.runner_fee_kobo} />
              </DetailItem>
              <DetailItem label="Tips" hint="100% theirs, always">
                <Money kobo={money.tips_kobo} />
              </DetailItem>
              <DetailItem label="Paid out">
                <Money kobo={wallet?.paid_out_all_time_kobo} />
              </DetailItem>
              <DetailItem label="Awaiting payout">
                <Money kobo={wallet?.pending_payouts_kobo} />
              </DetailItem>
            </DetailList>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              What Errand earned
              <InfoHint label="About platform earnings from this rider">
                Every row in the platform ledger attributed to this rider: commission on their
                trips, plan fees they paid, and any instant-payout charge. Anything written off as
                uncollectable shows as a negative adjustment.
              </InfoHint>
            </CardTitle>
            <CardDescription>From the platform ledger</CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList columns={2}>
              <DetailItem label="Total">
                <span className="text-base font-semibold">
                  <Money kobo={money.platform_net_kobo} />
                </span>
              </DetailItem>
              <DetailItem label="Take of their fees" hint="Commission ÷ fees earned">
                {money.runner_fee_kobo
                  ? formatPct(
                      ((money.platform_commission_kobo ?? 0) / money.runner_fee_kobo) * 100,
                      2,
                    )
                  : '—'}
              </DetailItem>
              <DetailItem label="Trip commission">
                <Money kobo={money.platform_commission_kobo} />
              </DetailItem>
              <DetailItem label="Plan fees">
                <Money kobo={money.platform_subscription_kobo} />
              </DetailItem>
              <DetailItem label="Instant-payout fees">
                <Money kobo={money.platform_payout_fee_kobo} />
              </DetailItem>
              <DetailItem label="Current rate">
                {formatPct(money.fee_pct, 2)}
                {money.cap_kobo != null && (
                  <span className="text-muted-foreground">
                    {' '}
                    capped <Money kobo={money.cap_kobo} />
                  </span>
                )}
              </DetailItem>
            </DetailList>
          </CardContent>
        </Card>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-1.5">
          <h3 className="text-sm font-medium">Recent delivered trips</h3>
          <InfoHint label="About this list">
            The last twelve deliveries. Open an order&rsquo;s money trail to see every wallet,
            platform and debt row it produced, with the settlement check run live.
          </InfoHint>
        </div>
        {recent.length === 0 ? (
          <EmptyState
            icon={CoinsIcon}
            title="No delivered trips"
            description="Nothing has been settled for this rider yet."
          />
        ) : (
          <div className="bg-card overflow-hidden rounded-xl border">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="bg-muted/40">Order</TableHead>
                    <TableHead className="bg-muted/40">Delivered</TableHead>
                    <TableHead className="bg-muted/40 text-right">Distance</TableHead>
                    <TableHead className="bg-muted/40 text-right">Fee</TableHead>
                    <TableHead className="bg-muted/40 text-right">Tip</TableHead>
                    <TableHead className="bg-muted/40 text-right">Order total</TableHead>
                    <TableHead className="bg-muted/40 w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recent.map((t) => (
                    <TableRow key={t.order_id}>
                      <TableCell className="font-mono text-xs">#{t.ref}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        <RelativeTime value={t.delivered_at} />
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {t.distance_meters != null
                          ? `${(t.distance_meters / 1000).toFixed(1)} km`
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money kobo={t.fee_kobo} mono />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money kobo={t.tip_kobo} mono />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money kobo={t.order_total_kobo} mono />
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/orders/${t.order_id}/money` as Route}
                          className="text-xs font-medium hover:underline"
                        >
                          Money
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
