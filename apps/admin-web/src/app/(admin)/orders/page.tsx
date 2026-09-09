import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatusBadge } from '@/components/admin/status-badge';
import {
  loadLiveCounts,
  loadOrders,
  loadRefundPolicy,
  loadVillageOptions,
  ORDER_FACET_KEYS,
  ORDER_SORTABLE,
} from '@/components/orders/queries';
import { OrdersTable } from '@/components/orders/orders-table';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';

export const metadata: Metadata = { title: 'Live orders' };

export default async function LiveOrdersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'placed_at',
    defaultDir: 'desc',
    sortable: ORDER_SORTABLE,
    facetKeys: ORDER_FACET_KEYS,
  });

  const [{ rows, total, error }, counts, villageOptions, refundPolicy] = await Promise.all([
    loadOrders(params, { activeOnly: true }),
    loadLiveCounts(),
    loadVillageOptions(),
    loadRefundPolicy(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Overview' }, { label: 'Live orders' }]}>
      <PageHeader
        title="Live orders"
        description="Orders still in flight."
        info="Anything not yet delivered or cancelled: just placed, being prepared, waiting on a runner, or on the road. The list refreshes on its own."
        meta={
          error ? undefined : (
            <>
              <span>{formatNumber(counts.active)} in flight</span>
              <span>{formatNumber(counts.awaitingRunner)} waiting on a runner</span>
              {counts.disputed > 0 && <span>{formatNumber(counts.disputed)} disputed</span>}
            </>
          )
        }
        actions={
          <Link
            href={'/orders-all' as Route}
            className="text-muted-foreground hover:text-foreground text-sm hover:underline"
          >
            All orders
          </Link>
        }
      >
        {!error && counts.needsAttention > 0 && (
          <Link
            href={'/orders?issue=any' as Route}
            className="hover:bg-muted/40 inline-flex w-fit items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors"
          >
            <StatusBadge tone="warning">{formatNumber(counts.needsAttention)}</StatusBadge>
            {counts.needsAttention === 1 ? 'order needs' : 'orders need'} someone to look at them
          </Link>
        )}
      </PageHeader>

      {error ? (
        <ErrorState
          title="Live orders could not be loaded"
          message={`${error} — nothing has been changed. Refresh to try again.`}
        />
      ) : (
        <OrdersTable
          mode="live"
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          villageOptions={villageOptions}
          refundPolicy={refundPolicy}
        />
      )}
    </PageShell>
  );
}
