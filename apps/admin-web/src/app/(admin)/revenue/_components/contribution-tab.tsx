import Link from 'next/link';
import type { Route } from 'next';
import { BikeIcon, StoreIcon } from 'lucide-react';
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
import { formatPct } from '@/components/money/ledger-labels';
import { formatNumber } from '@/lib/format';
import type { RunnerContribution, VendorContribution } from '../_lib/queries';

export function RunnerContributionTab({ rows }: { rows: RunnerContribution[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState icon={BikeIcon} title="No runners yet" description="Nothing to attribute." />
    );
  }
  const total = rows.reduce((s, r) => s + (r.net_kobo ?? 0), 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium">What Errand earns from each rider</h3>
        <InfoHint label="About runner contribution">
          Commission, plan fees and instant-payout charges, against what that rider delivered. The
          take is commission over the fees those trips paid — it falls as trips get longer, because
          the cap is a ceiling. Tips are not here and never will be: they are 100% the
          rider&rsquo;s.
        </InfoHint>
      </div>

      <div className="bg-card overflow-hidden rounded-xl border">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">Runner</TableHead>
                <TableHead className="bg-muted/40 text-right">Trips</TableHead>
                <TableHead className="bg-muted/40 text-right">Fees paid out</TableHead>
                <TableHead className="bg-muted/40 text-right">Commission</TableHead>
                <TableHead className="bg-muted/40 text-right">Plan</TableHead>
                <TableHead className="bg-muted/40 text-right">Payout fees</TableHead>
                <TableHead className="bg-muted/40 text-right">Errand keeps</TableHead>
                <TableHead className="bg-muted/40 text-right">Take</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.runner_id}>
                  <TableCell>
                    <Link
                      href={`/runners/${r.runner_id}?tab=earnings` as Route}
                      className="font-medium hover:underline"
                    >
                      {r.name ?? 'Runner'}
                    </Link>
                    <div className="text-muted-foreground text-xs">{r.phone ?? '—'}</div>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {formatNumber(r.delivered_trips)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={r.runner_fee_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={r.commission_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={r.subscription_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={r.payout_fee_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    <Money kobo={r.net_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {formatPct(r.commission_take_pct, 2)}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableCell className="font-medium">All riders</TableCell>
                <TableCell colSpan={5} />
                <TableCell className="text-right font-semibold">
                  <Money kobo={total} mono />
                </TableCell>
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

export function VendorContributionTab({ rows }: { rows: VendorContribution[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState icon={StoreIcon} title="No vendors yet" description="Nothing to attribute." />
    );
  }
  const total = rows.reduce((s, r) => s + (r.net_kobo ?? 0), 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium">What Errand earns from each vendor</h3>
        <InfoHint label="About vendor contribution">
          Commission on the basket, the customer&rsquo;s service fee on their orders, and their plan
          fee. Gross order value is the customer&rsquo;s money passing through — the take is what
          Errand keeps of it.
        </InfoHint>
      </div>

      <div className="bg-card overflow-hidden rounded-xl border">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">Vendor</TableHead>
                <TableHead className="bg-muted/40 text-right">Delivered</TableHead>
                <TableHead className="bg-muted/40 text-right">Gross value</TableHead>
                <TableHead className="bg-muted/40 text-right">Commission</TableHead>
                <TableHead className="bg-muted/40 text-right">Service fee</TableHead>
                <TableHead className="bg-muted/40 text-right">Plan</TableHead>
                <TableHead className="bg-muted/40 text-right">Errand keeps</TableHead>
                <TableHead className="bg-muted/40 text-right">Take</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.vendor_id}>
                  <TableCell>
                    <Link
                      href={`/vendors/${r.vendor_id}?tab=billing` as Route}
                      className="font-medium hover:underline"
                    >
                      {r.name ?? 'Vendor'}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {formatNumber(r.delivered_orders)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={r.gmv_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={r.vendor_commission_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={r.service_fee_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={r.subscription_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    <Money kobo={r.net_kobo} mono />
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {formatPct(r.take_pct, 2)}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableCell className="font-medium">All vendors</TableCell>
                <TableCell colSpan={5} />
                <TableCell className="text-right font-semibold">
                  <Money kobo={total} mono />
                </TableCell>
                <TableCell />
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
