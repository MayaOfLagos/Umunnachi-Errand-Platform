import { RouteIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { StatusBadge } from '@/components/admin/status-badge';
import { formatDistance, formatPct } from '@/components/money/ledger-labels';
import { formatNaira, formatNumber } from '@/lib/format';
import type { CommissionBand } from '../_lib/queries';

export interface CommissionBandTabProps {
  bands: CommissionBand[];
}

/**
 * Pre-mortem 5.2, on a screen. The cap means Errand keeps a smaller share of a
 * long trip than a short one, which is a deliberate decision — long trips are
 * the hardest to fill, and "Errand never takes more than ₦200 from one trip" is
 * the sentence riders repeat to each other. The failure this page exists to
 * prevent is that decision quietly becoming an accident: average trip distance
 * creeps up, commission per trip falls, and nothing anywhere explains why.
 */
export function CommissionBandTab({ bands }: CommissionBandTabProps) {
  if (bands.length === 0) {
    return (
      <EmptyState
        icon={RouteIcon}
        title="No delivered trips yet"
        description="Once riders start delivering, their commission appears here split by how far they rode."
      />
    );
  }

  const rate = Number(bands[0]?.rate_pct ?? 0);
  const cap = bands[0]?.cap_kobo ?? null;
  const bindsAbove = bands[0]?.cap_binds_above_fee_kobo ?? null;

  const withTrips = bands.filter((b) => (b.trips ?? 0) > 0);
  const trips = withTrips.reduce((s, b) => s + (b.trips ?? 0), 0);
  const chargedKobo = bands.reduce((s, b) => s + (b.charged_kobo ?? 0), 0);
  const chargedTrips = bands.reduce((s, b) => s + (b.charged_trips ?? 0), 0);
  const cappedTrips = bands.reduce((s, b) => s + (b.modelled_capped_trips ?? 0), 0);
  const biggestFee = Math.max(0, ...bands.map((b) => b.max_runner_fee_kobo ?? 0));

  // The widest bar in the table scales to the biggest modelled figure, so the
  // shape of the fall-off is readable without a second chart library.
  const widest = Math.max(1, ...bands.map((b) => Number(b.modelled_take_pct ?? 0)));

  return (
    <div className="flex flex-col gap-6">
      {cappedTrips === 0 && bindsAbove != null && (
        <Alert>
          <AlertTitle>The cap has never cost Errand anything</AlertTitle>
          <AlertDescription>
            At {formatPct(rate, 0)} of the rider&rsquo;s fee it only starts to bind above a{' '}
            {formatNaira(bindsAbove)} fee, and the best-paid trip Errand has ever delivered paid{' '}
            {formatNaira(biggestFee)}. So the {cap != null ? formatNaira(cap) : 'cap'} promise is
            free today &mdash; and it stops being free the moment trips get longer, which is what
            this page is here to show.
          </AlertDescription>
        </Alert>
      )}

      {chargedTrips === 0 && (
        <Alert>
          <AlertTitle>No runner commission has been charged yet</AlertTitle>
          <AlertDescription>
            Every delivered order on this database settled before the commission lever existed, so
            the charged column is empty by construction. The modelled column prices those same real
            trips &mdash; real distances, real fees &mdash; at today&rsquo;s rate and cap, which is
            how the effect of the cap is visible before the first commission row exists.
          </AlertDescription>
        </Alert>
      )}

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Commission by trip distance</CardTitle>
            <InfoHint label="About the distance bands">
              The bands are the same ones dispatch ranks riders in, so a band means one thing across
              the whole platform. <strong>Charged</strong> is what the ledger actually holds.{' '}
              <strong>Modelled</strong> prices the same delivered trips at today&rsquo;s{' '}
              {formatPct(rate, 0)} rate and {cap != null ? formatNaira(cap) : 'no'} cap, and is the
              answer to &ldquo;what does the cap do to our take at each distance&rdquo;.
            </InfoHint>
          </div>
          <CardDescription>
            {formatNumber(trips)} delivered trips · rate {formatPct(rate, 0)} · cap{' '}
            {cap != null ? formatNaira(cap) : 'none'} · binds above{' '}
            {bindsAbove != null ? formatNaira(bindsAbove) : '—'} of fee
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">Band</TableHead>
                  <TableHead className="bg-muted/40 text-right">Trips</TableHead>
                  <TableHead className="bg-muted/40 text-right">Avg distance</TableHead>
                  <TableHead className="bg-muted/40 text-right">Avg rider fee</TableHead>
                  <TableHead className="bg-muted/40 text-right">Charged</TableHead>
                  <TableHead className="bg-muted/40 text-right">Modelled</TableHead>
                  <TableHead className="bg-muted/40 w-44">Modelled take</TableHead>
                  <TableHead className="bg-muted/40 text-right">Capped</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bands.map((b) => {
                  const empty = (b.trips ?? 0) === 0;
                  const take = Number(b.modelled_take_pct ?? 0);
                  return (
                    <TableRow key={b.band} className={empty ? 'text-muted-foreground' : undefined}>
                      <TableCell className="font-medium">
                        {b.band_label}
                        {empty && (
                          <div className="text-muted-foreground text-xs font-normal">
                            Never delivered
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {formatNumber(b.trips)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {empty ? '—' : formatDistance(b.avg_distance_m)}
                      </TableCell>
                      <TableCell className="text-right">
                        {empty ? '—' : <Money kobo={b.avg_runner_fee_kobo} mono />}
                      </TableCell>
                      <TableCell className="text-right">
                        {(b.charged_trips ?? 0) > 0 ? (
                          <>
                            <Money kobo={b.charged_kobo} mono />
                            <div className="text-muted-foreground text-xs">
                              {formatPct(b.charged_take_pct)} · {formatNumber(b.charged_trips)}{' '}
                              trips
                            </div>
                          </>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {empty ? '—' : <Money kobo={b.modelled_kobo} mono />}
                      </TableCell>
                      <TableCell>
                        {empty ? null : (
                          <div className="flex items-center gap-2">
                            <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
                              <div
                                className="bg-foreground/70 h-full rounded-full"
                                style={{ width: `${Math.max(2, (take / widest) * 100)}%` }}
                              />
                            </div>
                            <span className="w-12 text-right font-mono text-xs tabular-nums">
                              {formatPct(take, 2)}
                            </span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {empty ? (
                          '—'
                        ) : (b.modelled_capped_trips ?? 0) > 0 ? (
                          <StatusBadge tone="warning">
                            {formatNumber(b.modelled_capped_trips)}
                          </StatusBadge>
                        ) : (
                          <span className="text-muted-foreground text-xs">None</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-xs">
        Charged so far: <Money kobo={chargedKobo} mono className="text-foreground" /> across{' '}
        {formatNumber(chargedTrips)} trips. A rider is told this number on the trip card before they
        accept, never discovered afterwards.
      </p>
    </div>
  );
}
