import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatStrip, StatTile } from '@/components/growth/stat-strip';
import { formatNaira, formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { PaymentsTable } from './_components/payments-table';
import {
  PAYMENT_SORTABLE,
  loadCurrencyOptions,
  loadPaymentSummary,
  loadPayments,
} from './_lib/queries';

export const metadata: Metadata = { title: 'Payments' };

const FACET_KEYS = ['provider', 'status', 'currency', 'from', 'to'] as const;

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'created_at',
    defaultDir: 'desc',
    sortable: PAYMENT_SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const [{ rows, total, error }, summary, currencies] = await Promise.all([
    loadPayments(params),
    loadPaymentSummary(params),
    loadCurrencyOptions(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Payments' }]}>
      <PageHeader
        title="Payments"
        description="What customers paid, and what settled."
        info="One row per payment intent with the provider's own result beside it. A row that never settled usually means the customer abandoned checkout rather than anything failing on our side."
        meta={
          !error ? <span>{formatNumber(total)} payments match the current filters</span> : undefined
        }
      />

      {!error && (
        <StatStrip>
          <StatTile label="Payments" value={formatNumber(summary.count)} />
          <StatTile
            label="Gross taken"
            value={formatNaira(summary.grossKobo)}
            tone="success"
            hint={
              summary.truncated
                ? 'At least — more rows match than could be summed'
                : summary.otherCurrencyCount > 0
                  ? `Naira only — ${formatNumber(summary.otherCurrencyCount)} charged in another currency`
                  : 'Captured, settled and refunded intents'
            }
          />
          <StatTile label="Settled" value={formatNumber(summary.settled)} />
          <StatTile
            label="Failed"
            value={formatNumber(summary.failed)}
            tone={summary.failed > 0 ? 'destructive' : 'default'}
          />
          <StatTile
            label="Refunded"
            value={formatNaira(summary.refundedKobo)}
            tone={summary.refundedKobo > 0 ? 'warning' : 'default'}
          />
        </StatStrip>
      )}

      {error ? (
        <ErrorState title="Couldn't load payments" message={error} />
      ) : (
        <PaymentsTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          currencyOptions={currencies.map((c) => ({ value: c, label: c }))}
        />
      )}
    </PageShell>
  );
}
