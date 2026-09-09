import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { OrdersTable } from '@/components/orders/orders-table';
import {
  loadOrders,
  loadRefundPolicy,
  loadVillageOptions,
  ORDER_FACET_KEYS,
  ORDER_SORTABLE,
} from '@/components/orders/queries';
import { EXPORT_ROW_CAP } from '@/components/orders/order-schemas';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';

export const metadata: Metadata = { title: 'Orders' };

/** Default window on a cold visit — a year of history is nobody's first question. */
const DEFAULT_DAYS = 30;

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default async function AllOrdersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const raw = await searchParams;

  // A bare `/orders-all` lands on the last 30 days — but as a real filter in the URL, so the
  // date picker shows it and "Reset" widens to all time instead of silently narrowing.
  if (Object.keys(raw).length === 0) {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - (DEFAULT_DAYS - 1));
    redirect(`/orders-all?from=${dateKey(from)}&to=${dateKey(to)}` as Route);
  }

  const params = parseTableSearchParams(raw, {
    defaultSort: 'placed_at',
    defaultDir: 'desc',
    sortable: ORDER_SORTABLE,
    facetKeys: ORDER_FACET_KEYS,
  });

  const [{ rows, total, error }, villageOptions, refundPolicy] = await Promise.all([
    loadOrders(params),
    loadVillageOptions(),
    loadRefundPolicy(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Fulfillment' }, { label: 'Orders' }]}>
      <PageHeader
        title="Orders"
        description="Every order ever placed."
        info="The full history in any state, cancelled and failed included. Filters and search live in the URL, so a filtered view can be shared with someone else or exported exactly as it stands."
        meta={
          error ? undefined : (
            <>
              <span>{formatNumber(total)} orders match</span>
              {total > EXPORT_ROW_CAP && (
                <span>
                  exports stop at {formatNumber(EXPORT_ROW_CAP)} rows — narrow the dates first
                </span>
              )}
            </>
          )
        }
        actions={
          <Link
            href={'/orders' as Route}
            className="text-muted-foreground hover:text-foreground text-sm hover:underline"
          >
            Live orders
          </Link>
        }
      />

      {error ? (
        <ErrorState
          title="Orders could not be loaded"
          message={`${error} — nothing has been changed. Refresh to try again.`}
        />
      ) : (
        <OrdersTable
          mode="all"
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
