import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { NewVendorButton } from './_components/new-vendor-button';
import { VendorsTable } from './_components/vendors-table';
import { loadVendorFormLookups, loadVendors } from './_lib/queries';

export const metadata: Metadata = { title: 'Vendors' };

const SORTABLE = [
  'name',
  'category',
  'market_name',
  'village_name',
  'rating_avg',
  'orders_7d',
  'revenue_7d_kobo',
  'status',
  'created_at',
] as const;
const FACET_KEYS = ['category', 'market', 'village', 'status', 'verified'] as const;

export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'created_at',
    defaultDir: 'desc',
    sortable: SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const [{ rows, total, kycStatusById, error }, lookups] = await Promise.all([
    loadVendors(params),
    loadVendorFormLookups(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Vendors' }]}>
      <PageHeader
        title="Vendors"
        description="Every stall on the platform."
        info="Food, groceries, pharmacy and everything else. Open a vendor to reach their account, billing, verification and audit trail."
        meta={!error ? <span>{formatNumber(total)} match the current filters</span> : undefined}
        actions={<NewVendorButton lookups={lookups} />}
      />

      {error ? (
        <ErrorState title="Couldn't load vendors" message={error} />
      ) : (
        <VendorsTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          markets={lookups.markets}
          villages={lookups.villages}
          lookups={lookups}
          kycStatusById={kycStatusById}
        />
      )}
    </PageShell>
  );
}
