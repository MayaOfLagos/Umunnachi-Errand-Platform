import type { Route } from 'next';
import Link from 'next/link';
import type { Database } from '@errand/db-types';
import { ChevronLeftIcon, ChevronRightIcon, ReceiptTextIcon } from 'lucide-react';
import { Money, RelativeTime } from '@/components/oso/display';
import { EmptyState } from '@/components/oso/states';
import { ListCard, ListStack, txMedallion } from '@/components/oso/list-card';
import { StatusPill } from '@/components/oso/status-pill';
import { humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

export type LedgerRow = Database['public']['Views']['runner_wallet_ledger']['Row'] & {
  /**
   * Set by the page for a `cancel-runner:<order_id>` credit: what a cancellation paid
   * the rider for the trip. The view calls it a "Delivery fee"; nothing was delivered.
   */
  cancel_share?: boolean;
};

export const TYPE_FILTERS = [
  { key: 'all', label: 'All', types: null as readonly string[] | null },
  { key: 'earnings', label: 'Earnings', types: ['earning', 'tip'] },
  { key: 'payouts', label: 'Withdrawals', types: ['payout'] },
  { key: 'other', label: 'Other', types: ['refund', 'referral_credit', 'adjustment'] },
] as const;

export type LedgerFilterKey = (typeof TYPE_FILTERS)[number]['key'];

export function typesForFilter(key: string | undefined): readonly string[] | null {
  return TYPE_FILTERS.find((f) => f.key === key)?.types ?? null;
}

function LedgerRowView({ row }: { row: LedgerRow }) {
  const label = row.cancel_share ? 'Trip, cancelled order' : (row.label ?? humanize(row.type));
  // `note` often just restates `label` with a detail appended - keep only the
  // part `label` does not already say. A cancel share's note ("Trip on cancelled
  // order E…") says nothing the title and the order ref do not.
  const extraNote =
    !row.cancel_share && row.note && !row.note.toLowerCase().startsWith(label.toLowerCase())
      ? row.note
      : null;
  const failed = row.status === 'failed' || row.status === 'reversed';
  const payoutPending = row.type === 'payout' && row.payout_status && row.payout_status !== 'paid';
  const { icon, tone } = txMedallion(row.type);

  const subtitle = [row.order_ref ? 'Order #' + row.order_ref : null, extraNote]
    .filter(Boolean)
    .join(' · ');

  return (
    <ListCard
      icon={icon}
      tone={failed ? 'stop' : tone}
      title={label}
      subtitle={subtitle || undefined}
      meta={<RelativeTime value={row.created_at} />}
      amount={<Money kobo={row.signed_kobo} tone="auto" size="inline" />}
      status={
        payoutPending ? (
          <StatusPill kind="payout" value={row.payout_status} />
        ) : failed ? (
          <span className="bg-stop-wash text-stop-ink rounded-pill px-2 py-0.5 text-[11.5px] font-semibold">
            {humanize(row.status ?? undefined)}
          </span>
        ) : null
      }
    />
  );
}

function FilterChips({ active, buildHref }: { active: string; buildHref: (key: string) => Route }) {
  return (
    <div
      className="bleed-x flex gap-2 overflow-x-auto pb-1"
      role="tablist"
      aria-label="Filter transactions"
    >
      {TYPE_FILTERS.map((f) => (
        <Link
          key={f.key}
          href={buildHref(f.key)}
          role="tab"
          aria-selected={active === f.key}
          className={cn(
            'rounded-pill inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-3.5 text-[13px] font-semibold transition-colors',
            active === f.key ? 'bg-ink text-panel' : 'bg-panel-2 text-ink-2',
          )}
        >
          {f.label}
        </Link>
      ))}
    </div>
  );
}

export function LedgerList({
  rows,
  total,
  page,
  size,
  activeFilter,
  buildFilterHref,
  buildPageHref,
}: {
  rows: LedgerRow[];
  total: number;
  page: number;
  size: number;
  activeFilter: string;
  buildFilterHref: (key: string) => Route;
  buildPageHref: (page: number) => Route;
}) {
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  const hasPrev = page > 1;
  const hasNext = to < total;

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-card-title">Transactions</h2>
        <p className="text-meta mt-0.5">Every movement on your wallet</p>
      </div>

      <div>
        <FilterChips active={activeFilter} buildHref={buildFilterHref} />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          variant="inline"
          icon={ReceiptTextIcon}
          title="Nothing here yet"
          description={
            activeFilter === 'all'
              ? 'Sales, fees and payouts land here as they happen.'
              : 'No transactions match this filter yet.'
          }
          className="px-4 pb-5 pt-2"
        />
      ) : (
        <>
          <ListStack>
            {rows.map((row) => (
              <LedgerRowView key={row.id} row={row} />
            ))}
          </ListStack>

          <div className="text-meta flex items-center justify-between gap-3 px-1 pt-1">
            <span>
              {from}–{to} of {total}
            </span>
            <div className="flex items-center gap-1">
              <Link
                href={buildPageHref(page - 1)}
                aria-label="Previous page"
                aria-disabled={!hasPrev}
                className={cn(
                  'rounded-control grid size-12 place-items-center',
                  hasPrev
                    ? 'text-ink hover:bg-panel-2'
                    : 'text-ink-3 pointer-events-none opacity-40',
                )}
              >
                <ChevronLeftIcon className="size-[18px]" strokeWidth={2} />
              </Link>
              <Link
                href={buildPageHref(page + 1)}
                aria-label="Next page"
                aria-disabled={!hasNext}
                className={cn(
                  'rounded-control grid size-12 place-items-center',
                  hasNext
                    ? 'text-ink hover:bg-panel-2'
                    : 'text-ink-3 pointer-events-none opacity-40',
                )}
              >
                <ChevronRightIcon className="size-[18px]" strokeWidth={2} />
              </Link>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
