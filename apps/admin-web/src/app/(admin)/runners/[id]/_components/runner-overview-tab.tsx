import { BikeIcon, StarIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { kycStatusMeta } from '@/components/vendor-admin/_lib/labels';
import { formatNumber } from '@/lib/format';
import { humanize } from '@/lib/status';
import type { RunnerDirectoryRow } from '../_lib/queries';

export function RunnerOverviewTab({ runner }: { runner: RunnerDirectoryRow }) {
  const kyc = kycStatusMeta(runner.kyc_status);

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Runner details</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList columns={2}>
              <DetailItem label="Phone">{runner.phone ?? '—'}</DetailItem>
              <DetailItem label="Email">{runner.email ?? '—'}</DetailItem>
              <DetailItem label="Vehicle">
                <span className="inline-flex items-center gap-1.5">
                  <BikeIcon className="size-3.5" />
                  {humanize(runner.vehicle_type)}
                </span>
              </DetailItem>
              <DetailItem label="Plate number">{runner.plate_number ?? '—'}</DetailItem>
              <DetailItem label="Village">{runner.village_name ?? '—'}</DetailItem>
              <DetailItem label="Joined">
                <RelativeTime value={runner.joined_at} />
              </DetailItem>
              <DetailItem label="Current status">
                <StatusBadge kind="runner" value={runner.status} dot />
              </DetailItem>
              <DetailItem label="Last seen">
                <RelativeTime value={runner.last_seen_at} />
              </DetailItem>
              {runner.status === 'online' && runner.online_since && (
                <DetailItem label="Online since">
                  <RelativeTime value={runner.online_since} />
                </DetailItem>
              )}
              {runner.last_lat != null && runner.last_lng != null && (
                <DetailItem
                  label="Last known position"
                  hint={<RelativeTime value={runner.location_recorded_at} />}
                >
                  {runner.last_lat.toFixed(5)}, {runner.last_lng.toFixed(5)}
                </DetailItem>
              )}
              {runner.is_suspended && runner.suspended_reason && (
                <DetailItem label="Suspension reason" span>
                  {runner.suspended_reason}
                </DetailItem>
              )}
            </DetailList>
          </CardContent>
        </Card>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Performance</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList columns={1}>
              <DetailItem label="Rating">
                <span className="inline-flex items-center gap-1">
                  <StarIcon className="size-3.5 fill-amber-400 text-amber-500" />
                  {runner.rating_avg != null ? runner.rating_avg.toFixed(1) : '—'}
                  <span className="text-muted-foreground">
                    ({formatNumber(runner.ratings_count)})
                  </span>
                </span>
              </DetailItem>
              <DetailItem label="Trips (all time)">{formatNumber(runner.trips_count)}</DetailItem>
              <DetailItem label="Trips today">{formatNumber(runner.trips_today)}</DetailItem>
              <DetailItem label="Earned today">
                <Money kobo={runner.earnings_today_kobo} />
              </DetailItem>
              <DetailItem label="Wallet balance">
                <Money kobo={runner.balance_kobo} />
              </DetailItem>
            </DetailList>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Verification</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList columns={1}>
              <DetailItem label="KYC status">
                <StatusBadge tone={kyc.tone}>{kyc.label}</StatusBadge>
              </DetailItem>
              <DetailItem label="Verified">
                {runner.is_verified ? (
                  <RelativeTime value={runner.verified_at} />
                ) : (
                  <span className="text-muted-foreground">Not verified</span>
                )}
              </DetailItem>
              <DetailItem label="Bank accounts">
                {formatNumber(runner.bank_accounts_count)} on file
                {(runner.verified_bank_accounts_count ?? 0) > 0 ? (
                  <span className="text-muted-foreground">
                    {' '}
                    · {formatNumber(runner.verified_bank_accounts_count)} verified
                  </span>
                ) : (
                  <span className="text-muted-foreground"> · none verified</span>
                )}
              </DetailItem>
            </DetailList>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
