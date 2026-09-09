import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { MenuTable } from './_components/menu-table';
import { NewItemButton } from './_components/new-item-button';
import { loadMenuItems, loadMenuLookups } from './_lib/queries';

export const metadata: Metadata = { title: 'Menu items' };

const SORTABLE = [
  'name',
  'vendor_name',
  'section',
  'price_kobo',
  'is_available',
  'stock_qty',
  'updated_at',
] as const;
const FACET_KEYS = ['vendor', 'section', 'availability', 'low_stock'] as const;

export default async function MenuPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'updated_at',
    defaultDir: 'desc',
    sortable: SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const [{ rows, total, error }, lookups] = await Promise.all([
    loadMenuItems(params),
    loadMenuLookups(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Menu items' }]}>
      <PageHeader
        title="Menu items"
        description="Every item, across all vendors."
        info="Dishes, groceries and pharmacy stock from every stall in one list. Vendors manage their own items — this view is for spotting pricing or availability problems platform-wide."
        meta={!error ? <span>{formatNumber(total)} match the current filters</span> : undefined}
        actions={<NewItemButton vendors={lookups.vendors} />}
      />

      {error ? (
        <ErrorState title="Couldn't load menu items" message={error} />
      ) : (
        <MenuTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          vendors={lookups.vendors}
          sections={lookups.sections}
        />
      )}
    </PageShell>
  );
}
