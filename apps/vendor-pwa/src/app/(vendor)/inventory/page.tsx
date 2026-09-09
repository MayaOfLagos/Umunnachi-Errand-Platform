import type { Metadata } from 'next';
import { createServerClient } from '@errand/api-client/server';
import { LockedState } from '@/components/ahia/gate';
import { PageHeader } from '@/components/ahia/display';
import { ErrorState } from '@/components/ahia/states';
import { InventoryBoard } from '@/components/catalog/inventory-board';
import { featureLock, getVendorContext } from '@/lib/vendor';

export const metadata: Metadata = { title: 'Inventory' };

export default async function InventoryPage() {
  const lock = await featureLock('inventory');
  if (lock) return <LockedState feature="inventory" reason={lock.reason} />;

  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  const { data, error } = await sb
    .from('vendor_menu')
    .select('*')
    .eq('vendor_id', vendorId)
    .eq('kind', 'inventory')
    .order('section', { ascending: true })
    .order('name', { ascending: true });

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Inventory"
        description="What you have on hand."
        info="Every change to a count is saved with its reason, so you can always see why a number moved and who moved it."
      />
      {error ? (
        <ErrorState message="Could not load your stock list. Refresh to try again." />
      ) : (
        <InventoryBoard vendorId={vendorId} initialItems={data ?? []} />
      )}
    </div>
  );
}
