import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatStrip, StatTile } from '@/components/growth/stat-strip';
import { formatNaira, formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { IssueRefundDialog } from './_components/issue-refund-dialog';
import { RefundsTable } from './_components/refunds-table';
import { REFUND_SORTABLE, loadRefundSummary, loadRefunds } from './_lib/queries';

export const metadata: Metadata = { title: 'Refunds' };

const FACET_KEYS = ['status', 'source', 'from', 'to'] as const;

export default async function RefundsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'created_at',
    defaultDir: 'desc',
    sortable: REFUND_SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const [{ rows, total, error }, summary] = await Promise.all([
    loadRefunds(params),
    loadRefundSummary(params),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Refunds' }]}>
      <PageHeader
        title="Refunds"
        description="Money given back to customers."
        info="A refund is credited to the customer's wallet rather than returned to their card, so it is spent on their next order. The original payment row keeps its own record."
        meta={
          !error ? <span>{formatNumber(total)} refunds match the current filters</span> : undefined
        }
        actions={<IssueRefundDialog />}
      />

      {!error && (
        <StatStrip>
          <StatTile label="Refunds" value={formatNumber(summary.count)} />
          <StatTile
            label="Value refunded"
            value={formatNaira(summary.totalKobo)}
            tone="warning"
            hint={
              summary.truncated
                ? 'At least — more rows match than could be summed'
                : 'Completed refunds only'
            }
          />
          <StatTile
            label="Issued by an admin"
            value={formatNumber(summary.manual)}
            hint="The rest came from cancellations"
          />
        </StatStrip>
      )}

      {error ? (
        <ErrorState title="Couldn't load refunds" message={error} />
      ) : (
        <RefundsTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
        />
      )}
    </PageShell>
  );
}
