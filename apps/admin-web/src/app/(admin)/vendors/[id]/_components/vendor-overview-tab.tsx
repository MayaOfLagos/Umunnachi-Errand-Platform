import { StarIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { Money } from '@/components/admin/money';
import { UserChip } from '@/components/admin/user-chip';
import { VENDOR_CATEGORY_LABELS, type VendorRow } from '@/components/commerce/types';
import { formatNumber } from '@/lib/format';
import type { RevenueDay } from '../_lib/queries';
import { VendorRevenueChart } from './vendor-revenue-chart';

function formatTime(t: string | null): string {
  if (!t) return '—';
  return t.slice(0, 5);
}

export function VendorOverviewTab({
  vendor,
  revenue,
}: {
  vendor: VendorRow;
  revenue: RevenueDay[];
}) {
  const revenue30d = revenue.reduce((s, d) => s + d.revenue_kobo, 0);
  const orders30dSum = revenue.reduce((s, d) => s + d.orders, 0);

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Shop details</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList columns={2}>
              <DetailItem label="Owner">
                <UserChip name={vendor.owner_name} phone={vendor.owner_phone} />
              </DetailItem>
              <DetailItem label="Phone">{vendor.phone ?? '—'}</DetailItem>
              <DetailItem label="Category">
                {VENDOR_CATEGORY_LABELS[vendor.category ?? 'other']}
              </DetailItem>
              <DetailItem label="Market · village">
                {vendor.market_name ?? '—'} · {vendor.village_name ?? '—'}
              </DetailItem>
              <DetailItem label="Hours">
                {formatTime(vendor.opens_at)} – {formatTime(vendor.closes_at)}
              </DetailItem>
              <DetailItem label="Minimum order">
                <Money kobo={vendor.min_order_kobo} />
              </DetailItem>
              <DetailItem label="Location">
                {vendor.lat != null && vendor.lng != null
                  ? `${vendor.lat.toFixed(5)}, ${vendor.lng.toFixed(5)}`
                  : '—'}
              </DetailItem>
              <DetailItem
                label="Commission"
                hint={
                  vendor.commission_pct == null ? 'Platform default' : 'Vendor-specific override'
                }
              >
                {vendor.effective_commission_pct != null
                  ? `${vendor.effective_commission_pct}%`
                  : '—'}
              </DetailItem>
              {vendor.tagline && (
                <DetailItem label="Tagline" span>
                  {vendor.tagline}
                </DetailItem>
              )}
              {vendor.status === 'suspended' && vendor.suspended_reason && (
                <DetailItem label="Suspension reason" span>
                  {vendor.suspended_reason}
                </DetailItem>
              )}
            </DetailList>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Revenue · last 30 days</CardTitle>
          </CardHeader>
          <CardContent>
            <VendorRevenueChart data={revenue} />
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
              <DetailItem label="Orders (7 days)">{formatNumber(vendor.orders_7d)}</DetailItem>
              <DetailItem label="Revenue (7 days)">
                <Money kobo={vendor.revenue_7d_kobo} />
              </DetailItem>
              <DetailItem label="Orders (30 days)">{formatNumber(vendor.orders_30d)}</DetailItem>
              <DetailItem label="Revenue (30 days)">
                <Money kobo={vendor.revenue_30d_kobo} />
              </DetailItem>
              <DetailItem label="Rating">
                <span className="inline-flex items-center gap-1">
                  <StarIcon className="size-3.5 fill-amber-400 text-amber-500" />
                  {vendor.rating_avg != null ? vendor.rating_avg.toFixed(1) : '—'}
                  <span className="text-muted-foreground">
                    ({formatNumber(vendor.ratings_count)})
                  </span>
                </span>
              </DetailItem>
              <DetailItem label="Menu items">{formatNumber(vendor.items_count)}</DetailItem>
            </DetailList>
          </CardContent>
        </Card>
        {revenue.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>This chart’s window</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList columns={1}>
                <DetailItem label="Delivered orders">{formatNumber(orders30dSum)}</DetailItem>
                <DetailItem label="Revenue">
                  <Money kobo={revenue30d} />
                </DetailItem>
              </DetailList>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
