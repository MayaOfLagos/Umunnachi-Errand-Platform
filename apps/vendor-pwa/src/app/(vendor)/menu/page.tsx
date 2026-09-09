import type { Metadata } from 'next';
import { createServerClient } from '@errand/api-client/server';
import { LockedState } from '@/components/ahia/gate';
import { PageHeader } from '@/components/ahia/display';
import { ErrorState } from '@/components/ahia/states';
import { MenuBoard } from '@/components/catalog/menu-board';
import { featureLock, getVendorContext } from '@/lib/vendor';

export const metadata: Metadata = { title: 'Menu' };

export default async function MenuPage() {
  const lock = await featureLock('menu');
  if (lock) return <LockedState feature="menu" reason={lock.reason} />;

  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  const { data, error } = await sb
    .from('vendor_menu')
    .select('*')
    .eq('vendor_id', vendorId)
    .eq('kind', 'menu')
    .order('section', { ascending: true })
    .order('display_order', { ascending: true });

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Menu"
        description="What customers see on your stall."
        info="Switching an item off hides it from customers today without deleting it, so tomorrow you can switch it back on rather than adding it again."
      />
      {error ? (
        <ErrorState message="Could not load your menu. Refresh to try again." />
      ) : (
        <MenuBoard vendorId={vendorId} initialItems={data ?? []} />
      )}
    </div>
  );
}
