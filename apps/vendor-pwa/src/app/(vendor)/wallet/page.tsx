import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { CalendarDaysIcon, DownloadIcon, HandCoinsIcon, WalletIcon } from 'lucide-react';
import type { Database } from '@errand/db-types';
import { createServerClient } from '@errand/api-client/server';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ahia/display';
import { LockedState } from '@/components/ahia/gate';
import { StatCard } from '@/components/ahia/stat-card';
import { ErrorState } from '@/components/ahia/states';
import { LapseBanner } from '@/components/money/lapse-banner';
import { formatNaira } from '@/lib/format';
import { parseTableSearchParams, toRange } from '@/lib/table-search-params';
import { featureLock, getVendorContext } from '@/lib/vendor';
import { LedgerTable } from './_components/ledger-table';

export const metadata: Metadata = { title: 'Wallet' };

const SORTABLE = ['created_at', 'signed_kobo'] as const;

export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lock = await featureLock('wallet');
  if (lock) return <LockedState feature="wallet" reason={lock.reason} />;

  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'created_at',
    sortable: SORTABLE,
    facetKeys: ['type', 'status'],
  });
  const { from, to } = toRange(params.page, params.size);

  let ledgerQuery = sb
    .from('vendor_wallet_ledger')
    .select('*', { count: 'exact' })
    .eq('vendor_id', vendorId);
  if (params.q) {
    const term = params.q.replace(/[%,]/g, ' ').trim();
    if (term) {
      ledgerQuery = ledgerQuery.or(
        `label.ilike.%${term}%,note.ilike.%${term}%,order_ref.ilike.%${term}%`,
      );
    }
  }
  if (params.facets.type?.length) {
    ledgerQuery = ledgerQuery.in(
      'type',
      params.facets.type as Database['public']['Enums']['tx_type'][],
    );
  }
  if (params.facets.status?.length) {
    ledgerQuery = ledgerQuery.in(
      'status',
      params.facets.status as Database['public']['Enums']['tx_status'][],
    );
  }
  ledgerQuery = ledgerQuery
    .order(params.sort ?? 'created_at', { ascending: params.dir === 'asc' })
    .range(from, to);

  const [{ data: summary }, { data: ledger, count, error }] = await Promise.all([
    sb.from('vendor_wallet_summary').select('*').eq('vendor_id', vendorId).maybeSingle(),
    ledgerQuery,
  ]);

  const weekTrend =
    summary?.earnings_this_week_kobo != null && summary?.earnings_prev_week_kobo != null
      ? summary.earnings_this_week_kobo >= summary.earnings_prev_week_kobo
        ? ('up' as const)
        : ('down' as const)
      : undefined;

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <LapseBanner entitlements={ctx?.entitlements} />
      <PageHeader
        title="Wallet"
        description="Your balance, earnings and every transaction, in one place."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={'/wallet/export' as Route}>
              <DownloadIcon /> Export CSV
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          title="Balance"
          value={formatNaira(summary?.balance_kobo)}
          hint={
            summary?.pending_payouts_kobo
              ? `${formatNaira(summary.pending_payouts_kobo)} in pending payouts`
              : 'Available to withdraw'
          }
          icon={WalletIcon}
          tone="good"
          href={'/payouts' as Route}
          hrefLabel="Request a payout"
        />
        <StatCard
          title="This week"
          value={formatNaira(summary?.earnings_this_week_kobo)}
          hint={
            summary?.earnings_prev_week_kobo != null
              ? `${formatNaira(summary.earnings_prev_week_kobo)} last week`
              : 'Delivered orders only'
          }
          trend={weekTrend}
          icon={CalendarDaysIcon}
        />
        <StatCard
          title="This month"
          value={formatNaira(summary?.earnings_this_month_kobo)}
          hint={
            summary?.last_earning_at ? 'Delivered orders only' : 'No sales yet this month'
          }
          icon={CalendarDaysIcon}
        />
        <StatCard
          title="All-time"
          value={formatNaira(summary?.earnings_all_time_kobo)}
          hint={
            summary?.tips_all_time_kobo
              ? `incl. ${formatNaira(summary.tips_all_time_kobo)} in tips`
              : 'Since your stall opened'
          }
          icon={HandCoinsIcon}
        />
      </div>

      {error ? (
        <ErrorState message="Could not load your wallet ledger. Refresh to try again." />
      ) : (
        <LedgerTable
          rows={ledger ?? []}
          total={count ?? 0}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
        />
      )}
    </div>
  );
}
