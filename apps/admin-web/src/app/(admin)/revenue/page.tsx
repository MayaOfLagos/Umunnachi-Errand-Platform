import type { Metadata } from 'next';
import type { Route } from 'next';
import { BanknoteIcon, CoinsIcon, PercentIcon, ReceiptIcon } from 'lucide-react';
import { ErrorState } from '@/components/admin/error-state';
import { InfoHint } from '@/components/admin/info-hint';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatCard } from '@/components/stat-card';
import { formatNaira, formatNumber } from '@/lib/format';
import { formatPct } from '@/components/money/ledger-labels';
import { CommissionBandTab } from './_components/commission-band-tab';
import { RunnerContributionTab, VendorContributionTab } from './_components/contribution-tab';
import { RevenueOverviewTab } from './_components/revenue-overview-tab';
import { RevenueTabs } from './_components/revenue-tabs';
import { loadRevenue } from './_lib/queries';

export const metadata: Metadata = { title: 'Revenue' };

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

export default async function RevenuePage({ searchParams }: PageProps) {
  const { tab } = await searchParams;
  const { kpis, days, sources, bands, runners, vendors, error } = await loadRevenue();

  const gmv30 = kpis?.gmv_30d_kobo ?? 0;
  const earn30 = kpis?.earnings_30d_kobo ?? 0;

  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Revenue' }]}>
      <PageHeader
        title="Revenue"
        description="What Errand earns, and what it only moves."
        info={
          <>
            <strong>Gross value</strong> is every naira customers paid — the basket, the delivery
            and the fee — most of which belongs to a vendor and a rider.{' '}
            <strong>Errand earnings</strong> is the platform ledger: commission, subscriptions,
            fees, less refunds and incentives. They are roughly six times apart. The admin dashboard
            used to show the first and call it revenue; nothing on this page does.
          </>
        }
        meta={
          <>
            <span>Last 30 days</span>
            <span>{formatNumber(kpis?.delivered_30d)} delivered orders</span>
            <span>{formatNumber(kpis?.ledger_rows)} ledger rows</span>
          </>
        }
      />

      {error ? (
        <ErrorState title="Couldn't load the revenue figures" message={error} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Gross value"
              value={formatNaira(gmv30)}
              hint="Basket + delivery + fee"
              icon={ReceiptIcon}
              href={'/orders-all' as Route}
              hrefLabel="View orders"
            />
            <StatCard
              title="Errand earnings"
              value={formatNaira(earn30)}
              hint={`${formatNaira(kpis?.earnings_all_time_kobo ?? 0)} all time`}
              icon={CoinsIcon}
              href={'/wallet-recon' as Route}
              hrefLabel="Reconcile the ledger"
            />
            <StatCard
              title="Take rate"
              value={formatPct(kpis?.take_rate_30d_pct, 1)}
              hint={`${formatPct(kpis?.take_rate_all_time_pct, 1)} all time`}
              icon={PercentIcon}
              href={'/settings' as Route}
              hrefLabel="Pricing settings"
            />
            <StatCard
              title="Earned per order"
              value={formatNaira(kpis?.earnings_per_order_30d_kobo ?? 0)}
              hint={`${formatNumber(kpis?.delivered_30d)} deliveries`}
              icon={BanknoteIcon}
              href={'/payments' as Route}
              hrefLabel="View payments"
            />
          </div>

          <p className="text-muted-foreground -mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            Of {formatNaira(gmv30)} that moved through Errand in the last 30 days, Errand kept{' '}
            {formatNaira(earn30)}.
            <InfoHint label="Why these two are not the same number">
              The rest went to vendors for the goods and to riders for the ride. A platform that
              reports the first figure as revenue overstates itself by the whole of its
              suppliers&rsquo; income.
            </InfoHint>
          </p>

          <RevenueTabs
            overview={<RevenueOverviewTab days={days} sources={sources} />}
            bands={<CommissionBandTab bands={bands} />}
            runners={<RunnerContributionTab rows={runners} />}
            vendors={<VendorContributionTab rows={vendors} />}
            defaultTab={tab}
          />
        </>
      )}
    </PageShell>
  );
}
