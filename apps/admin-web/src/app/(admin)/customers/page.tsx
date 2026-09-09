import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { CustomersTable } from './_components/customers-table';
import { loadCustomers, loadVillageOptions } from './_lib/queries';

export const metadata: Metadata = { title: 'Customers' };

const SORTABLE = [
  'joined_at',
  'orders_count',
  'ltv_kobo',
  'last_order_at',
  'wallet_balance_kobo',
] as const;
const FACET_KEYS = ['village', 'banned', 'has_orders', 'from', 'to'] as const;

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'joined_at',
    defaultDir: 'desc',
    sortable: SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const [{ rows, total, error }, villageOptions] = await Promise.all([
    loadCustomers(params),
    loadVillageOptions(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'People' }, { label: 'Customers' }]}>
      <PageHeader
        title="Customers"
        description="Everyone who has signed up."
        info="Look a customer up by name or phone when they contact support. Each row opens their order history, wallet and any disputes."
        meta={
          !error ? (
            <span>{formatNumber(total)} customers match the current filters</span>
          ) : undefined
        }
      />

      {error ? (
        <ErrorState title="Couldn't load customers" message={error} />
      ) : (
        <CustomersTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          villageOptions={villageOptions}
        />
      )}
    </PageShell>
  );
}
