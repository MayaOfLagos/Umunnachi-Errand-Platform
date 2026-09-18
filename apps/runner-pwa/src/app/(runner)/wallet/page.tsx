import type { ReactNode } from 'react';
import type { Metadata, Route } from 'next';
import type { Database } from '@errand/db-types';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { Card } from '@/components/oso/surface';
import { Money } from '@/components/oso/display';
import { ErrorState } from '@/components/oso/states';
import { DebtCard } from '@/components/money/debt-card';
import { formatNaira } from '@/lib/format';
import { isMissingRelation } from '@/lib/actions';
import { readEarningsSummary } from '@/lib/money';
import { getRunnerContext } from '@/lib/runner';
import { EarningsCard } from './_components/earnings-card';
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

  const [
    { data: summary },
    { data: ledger, count, error },
    { data: debt },
    { data: earningsJson, error: earningsError },
  ] = await Promise.all([
    sb.from('runner_wallet_summary').select('*').eq('runner_id', runnerId).maybeSingle(),
    ledgerQuery,
    // Hidden entirely at zero, so this read is the only thing that decides
    // whether a debt surface exists on this screen at all.
    sb.from('runner_debt_summary').select('*').eq('runner_id', runnerId).maybeSingle(),
    // `platform_ledger` is admin-only by RLS, which is right — it is Errand's
    // books. This definer read is how a rider sees their own share of it.
    sb.rpc('runner_earnings_summary'),
  ]);
  const earnings = readEarningsSummary(earningsJson);

  // Owner decision, 2026-09-17: a customer or Errand cancelling after the rider accepted
  // pays the rider for the trip, as an `earning` keyed `cancel-runner:<order_id>`.
  // `runner_wallet_ledger` calls every `earning` a "Delivery fee" and does not carry the
  // key, so ask `wallet_transactions` (the rider's own rows, by RLS) which of these rows
  // carry it. The key is the contract; nothing is inferred from the amount or the note.
  const earningIds = (ledger ?? [])
    .filter((r) => r.type === 'earning' && r.id)
    .map((r) => r.id as string);
  const { data: shareRows } = earningIds.length
    ? await sb
        .from('wallet_transactions')
        .select('id')
        .in('id', earningIds)
        .like('idempotency_key', 'cancel-runner:%')
    : { data: [] as { id: string }[] };
  const shares = new Set((shareRows ?? []).map((r) => r.id));
  const rows = (ledger ?? []).map((r) =>
    r.id && shares.has(r.id) ? { ...r, cancel_share: true } : r,
  );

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
        debtKobo={summary?.debt_kobo ?? 0}
        pendingPayoutsKobo={summary?.pending_payouts_kobo ?? 0}
        pendingPayoutsCount={summary?.pending_payouts_count ?? 0}
      />

      <DebtCard debt={debt} />

      <Card data-slot="earnings" className="flex flex-col gap-1">
        <p className="text-label mb-2">Paid to you</p>
        <EarningRow
          label="This week"
          value={
            <Money
              kobo={earnings?.week.payoutKobo ?? summary?.earnings_this_week_kobo}
              size="value"
            />
          }
          hint={
            earnings
              ? `${formatNaira(earnings.prevWeek.payoutKobo)} last week`
              : summary?.earnings_prev_week_kobo != null
                ? `${formatNaira(summary.earnings_prev_week_kobo)} last week`
                : 'Delivered orders only'
          }
        />
        <EarningRow
          label="This month"
          value={
            <Money
              kobo={earnings?.month.payoutKobo ?? summary?.earnings_this_month_kobo}
              size="value"
            />
          }
          hint={
            earnings && earnings.month.trips > 0
              ? `${earnings.month.trips} trip${earnings.month.trips === 1 ? '' : 's'} delivered`
              : 'No earnings yet this month'
          }
        />
        <EarningRow
          label="All-time"
          value={
            <Money
              kobo={earnings?.allTime.payoutKobo ?? summary?.earnings_all_time_kobo}
              size="value"
            />
          }
          hint={
            (earnings?.allTime.tipsKobo ?? summary?.tips_all_time_kobo)
              ? `incl. ${formatNaira(earnings?.allTime.tipsKobo ?? summary?.tips_all_time_kobo)} in tips, all yours`
              : 'Since you started riding'
          }
          last
        />
      </Card>

      {earnings ? (
        <EarningsCard summary={earnings} />
      ) : isMissingRelation(earningsError) ? (
        // Better than a fabricated split: say the truth and leave the real
        // figures above alone.
        <Card className="text-ink-2 text-[14.5px] leading-relaxed">
          The month-by-month breakdown of fees, Errand&rsquo;s share and tips is not switched on
          yet. Everything above is your real balance and your real earnings.
        </Card>
      ) : null}

      {error ? (
        <ErrorState message="Could not load your wallet ledger. Refresh to try again." />
      ) : (
        <LedgerList
          rows={rows}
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
  label,
  value,
  hint,
  last = false,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  last?: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 py-3 ${last ? '' : 'border-edge border-b'}`}>
      <div className="min-w-0 flex-1">
        <p className="text-ink text-[15px] font-semibold">{label}</p>
        {hint && <p className="text-ink-3 truncate text-[13px]">{hint}</p>}
      </div>
      <div className="shrink-0">{value}</div>
    </div>
  );
}
