import { CoinsIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from '@/components/admin/empty-state';
import { InfoHint } from '@/components/admin/info-hint';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import {
  LEDGER_SOURCES,
  LEDGER_SOURCE_NOTES,
  ledgerSourceLabel,
} from '@/components/money/ledger-labels';
import { formatNumber } from '@/lib/format';
import type { EarningsDay, SourceRecon } from '../_lib/queries';
import { EarningsSourceChart } from './earnings-source-chart';

export interface RevenueOverviewTabProps {
  days: EarningsDay[];
  sources: SourceRecon[];
}

export function RevenueOverviewTab({ days, sources }: RevenueOverviewTabProps) {
  const bySource = new Map(sources.map((s) => [s.source ?? '', s]));
  const earned = sources.reduce((sum, s) => sum + Math.max(s.net_kobo ?? 0, 0), 0);
  const ordered = LEDGER_SOURCES.filter((s) => bySource.has(s));
  const unknown = sources
    .map((s) => s.source ?? '')
    .filter((s) => !(LEDGER_SOURCES as readonly string[]).includes(s));

  return (
    <div className="flex flex-col gap-6">
      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Earnings by lever</CardTitle>
            <InfoHint label="About this chart">
              Every kobo Errand keeps, stacked by what produced it, over the last 90 days. Gross
              order value is not on this chart — it is roughly six times larger and would flatten
              everything here into the floor. The ratio between the two is the take rate above.
            </InfoHint>
          </div>
          <CardDescription>90 days · Africa/Lagos · from the platform ledger</CardDescription>
        </CardHeader>
        <CardContent className="p-4">
          <EarningsSourceChart
            data={days.map((d) => ({
              day: String(d.day),
              vendor_commission_kobo: d.vendor_commission_kobo ?? 0,
              service_fee_kobo: d.service_fee_kobo ?? 0,
              runner_commission_kobo: d.runner_commission_kobo ?? 0,
              vendor_subscription_kobo: d.vendor_subscription_kobo ?? 0,
              runner_subscription_kobo: d.runner_subscription_kobo ?? 0,
              runner_payout_fee_kobo: d.runner_payout_fee_kobo ?? 0,
              runner_incentive_kobo: d.runner_incentive_kobo ?? 0,
              refund_kobo: d.refund_kobo ?? 0,
              adjustment_kobo: d.adjustment_kobo ?? 0,
              referral_kobo: d.referral_kobo ?? 0,
              cancellation_retained_kobo: d.cancellation_retained_kobo ?? 0,
              refund_deduction_kobo: d.refund_deduction_kobo ?? 0,
            }))}
          />
        </CardContent>
      </Card>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-medium">Every lever, all time</h3>
          <InfoHint label="About the levers">
            A source with no rows has never earned anything yet — the runner levers start the first
            time a delivery settles after the commission migration, and the four in the design are
            commission per trip, subscriptions, instant-payout fees and the existing vendor
            commission. Tips are never a lever: 100% of every tip reaches the rider.
          </InfoHint>
        </div>

        {sources.length === 0 ? (
          <EmptyState
            icon={CoinsIcon}
            title="The platform ledger is empty"
            description="Nothing has been recorded as Errand's own income yet."
          />
        ) : (
          <div className="bg-card overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">Lever</TableHead>
                  <TableHead className="bg-muted/40 text-right">Net</TableHead>
                  <TableHead className="bg-muted/40 w-40">Share of income</TableHead>
                  <TableHead className="bg-muted/40 text-right">Rows</TableHead>
                  <TableHead className="bg-muted/40">First</TableHead>
                  <TableHead className="bg-muted/40">Last</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...ordered, ...unknown].map((key) => {
                  const row = bySource.get(key);
                  if (!row) return null;
                  const net = row.net_kobo ?? 0;
                  const share = earned > 0 && net > 0 ? (net / earned) * 100 : 0;
                  return (
                    <TableRow key={key}>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">{ledgerSourceLabel(key)}</span>
                          {LEDGER_SOURCE_NOTES[key] && (
                            <InfoHint label={`About ${ledgerSourceLabel(key)}`}>
                              {LEDGER_SOURCE_NOTES[key]}
                            </InfoHint>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Money
                          kobo={net}
                          tone={net < 0 ? 'debit' : 'neutral'}
                          sign={net < 0}
                          mono
                        />
                      </TableCell>
                      <TableCell>
                        {net > 0 ? (
                          <div className="flex items-center gap-2">
                            <Progress value={share} className="h-1.5" />
                            <span className="text-muted-foreground w-10 text-right text-xs tabular-nums">
                              {share.toFixed(0)}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">Paid out</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {formatNumber(row.rows_count)}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        <RelativeTime value={row.first_at} refreshMs={0} />
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        <RelativeTime value={row.last_at} refreshMs={0} />
                      </TableCell>
                    </TableRow>
                  );
                })}
                {LEDGER_SOURCES.filter((s) => !bySource.has(s)).map((key) => (
                  <TableRow key={key} className="text-muted-foreground">
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span>{ledgerSourceLabel(key)}</span>
                        {LEDGER_SOURCE_NOTES[key] && (
                          <InfoHint label={`About ${ledgerSourceLabel(key)}`}>
                            {LEDGER_SOURCE_NOTES[key]}
                          </InfoHint>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs">Nothing yet</TableCell>
                    <TableCell />
                    <TableCell className="text-right font-mono text-xs tabular-nums">0</TableCell>
                    <TableCell />
                    <TableCell />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
