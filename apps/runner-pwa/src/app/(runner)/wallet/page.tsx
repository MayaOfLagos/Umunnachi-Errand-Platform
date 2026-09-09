import type { ReactNode } from 'react';
import type { Metadata, Route } from 'next';
import { CalendarDaysIcon, HandCoinsIcon, type LucideIcon } from 'lucide-react';
import type { Database } from '@errand/db-types';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { Card } from '@/components/oso/surface';
import { Medallion } from '@/components/oso/list-card';
import { Money } from '@/components/oso/display';
import { ErrorState } from '@/components/oso/states';
import { formatNaira } from '@/lib/format';
import { getRunnerContext } from '@/lib/runner';
import { LedgerList, typesForFilter } from './_components/ledger-list';
import { WalletHero } from './_components/wallet-hero';

export const metadata: Metadata = { title: 'Wallet' };

const PAGE_SIZE = 20;

export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) {
    return (
      <>
        <PageHeader title="Wallet" description="Your balance and every transaction." />
        <ErrorState
          title="No runner account"
          message="This sign-in is not set up as a runner yet."
        />
      </>
    );
  }
  const runnerId = ctx.runner.id;
  const sb = await createServerClient();

  const params = await searchParams;
  const activeFilter = typeof params.type === 'string' ? params.type : 'all';
  const page = Math.max(1, Number(params.page) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let ledgerQuery = sb
    .from('runner_wallet_ledger')
    .select('*', { count: 'exact' })
    .eq('runner_id', runnerId);
  const types = typesForFilter(activeFilter);
  if (types) {
    ledgerQuery = ledgerQuery.in('type', [...types] as Database['public']['Enums']['tx_type'][]);
  }
  ledgerQuery = ledgerQuery.order('created_at', { ascending: false }).range(from, to);

  const [{ data: summary }, { data: ledger, count, error }] = await Promise.all([
    sb.from('runner_wallet_summary').select('*').eq('runner_id', runnerId).maybeSingle(),
    ledgerQuery,
  ]);

  function buildFilterHref(key: string): Route {
    return (key === 'all' ? '/wallet' : `/wallet?type=${key}`) as Route;
  }
  function buildPageHref(nextPage: number): Route {
    const qs = new URLSearchParams();
    if (activeFilter !== 'all') qs.set('type', activeFilter);
    if (nextPage > 1) qs.set('page', String(nextPage));
    const q = qs.toString();
    return (q ? `/wallet?${q}` : '/wallet') as Route;
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Wallet" description="Your balance and every transaction." />

      <WalletHero
        balanceKobo={summary?.balance_kobo ?? 0}
        availableKobo={summary?.available_kobo ?? 0}
        pendingPayoutsKobo={summary?.pending_payouts_kobo ?? 0}
        pendingPayoutsCount={summary?.pending_payouts_count ?? 0}
      />

      <Card data-slot="earnings" className="flex flex-col gap-1">
        <p className="text-label mb-2">Earnings</p>
        <EarningRow
          icon={CalendarDaysIcon}
          label="This week"
          value={<Money kobo={summary?.earnings_this_week_kobo} size="value" />}
          hint={
            summary?.earnings_prev_week_kobo != null
              ? `${formatNaira(summary.earnings_prev_week_kobo)} last week`
              : 'Delivered orders only'
          }
        />
        <EarningRow
          icon={CalendarDaysIcon}
          label="This month"
          value={<Money kobo={summary?.earnings_this_month_kobo} size="value" />}
          hint={summary?.last_earning_at ? 'Delivered orders only' : 'No earnings yet this month'}
        />
        <EarningRow
          icon={HandCoinsIcon}
          tone="go"
          label="All-time"
          value={<Money kobo={summary?.earnings_all_time_kobo} size="value" />}
          hint={
            summary?.tips_all_time_kobo
              ? `incl. ${formatNaira(summary.tips_all_time_kobo)} in tips`
              : 'Since you started riding'
          }
          last
        />
      </Card>

      {error ? (
        <ErrorState message="Could not load your wallet ledger. Refresh to try again." />
      ) : (
        <LedgerList
          rows={ledger ?? []}
          total={count ?? 0}
          page={page}
          size={PAGE_SIZE}
          activeFilter={activeFilter}
          buildFilterHref={buildFilterHref}
          buildPageHref={buildPageHref}
        />
      )}
    </div>
  );
}

/** One line of the earnings card: tile, label with its hint, and the figure. */
function EarningRow({
  icon,
  tone = 'neutral',
  label,
  value,
  hint,
  last = false,
}: {
  icon: LucideIcon;
  tone?: 'neutral' | 'go';
  label: string;
  value: ReactNode;
  hint?: string;
  last?: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 py-3 ${last ? '' : 'border-edge border-b'}`}>
      <Medallion icon={icon} tone={tone} className="size-10 rounded-[12px]" />
      <div className="min-w-0 flex-1">
        <p className="text-ink text-[15px] font-semibold">{label}</p>
        {hint && <p className="text-ink-3 truncate text-[13px]">{hint}</p>}
      </div>
      <div className="shrink-0">{value}</div>
    </div>
  );
}
