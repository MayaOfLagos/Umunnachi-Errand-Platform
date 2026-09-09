import type { Route } from 'next';
import Link from 'next/link';
import type { Database } from '@errand/db-types';
import { ChevronLeftIcon, ChevronRightIcon, ReceiptTextIcon } from 'lucide-react';
import { Money, RelativeTime } from '@/components/oso/display';
import { EmptyState } from '@/components/oso/states';
import { statusLabel } from '@/components/oso/status-pill';
import { Card, Rows } from '@/components/oso/surface';
import { humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

export type LedgerRow = Database['public']['Views']['runner_wallet_ledger']['Row'];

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
  const label = row.label ?? humanize(row.type);
  // `note` often just restates `label` with a detail appended — keep only the
  // part `label` does not already say, same trick as the vendor ledger column.
  const extraNote =
    row.note && !row.note.toLowerCase().startsWith(label.toLowerCase()) ? row.note : null;
  const showStatus = row.status !== 'completed';
  const statusTone = row.status === 'failed' || row.status === 'reversed' ? 'text-stop-ink' : '';
  const payoutNote =
    row.type === 'payout' && row.payout_status && row.payout_status !== 'paid'
      ? statusLabel('payout', row.payout_status)
      : null;

  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-ink truncate text-[15px] font-medium">{label}</p>
        <p className="text-ink-3 truncate text-[13px]">
          <RelativeTime value={row.created_at} />
          {row.order_ref && <> · Order #{row.order_ref}</>}
          {extraNote && <> · {extraNote}</>}
          {payoutNote && <> · {payoutNote}</>}
          {showStatus && <span className={statusTone}> · {humanize(row.status ?? undefined)}</span>}
        </p>
      </div>
      <Money kobo={row.signed_kobo} tone="auto" size="inline" className="shrink-0 font-semibold" />
    </div>
  );
}

function FilterChips({ active, buildHref }: { active: string; buildHref: (key: string) => Route }) {
  return (
    <div
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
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
            'rounded-pill inline-flex min-h-12 shrink-0 items-center whitespace-nowrap px-4 text-[13px] font-semibold transition-colors',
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
    <Card as="section" padded={false} className="overflow-hidden">
      <div className="px-4 pt-4">
        <h2 className="text-card-title">Transactions</h2>
        <p className="text-meta mt-0.5">Every movement on your wallet</p>
      </div>

      <div className="mt-3">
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
          <Rows className="px-4 pb-1">
            {rows.map((row) => (
              <LedgerRowView key={row.id} row={row} />
            ))}
          </Rows>

          <div className="border-edge text-meta mt-1 flex items-center justify-between gap-3 border-t px-4 py-3">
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
    </Card>
  );
}
