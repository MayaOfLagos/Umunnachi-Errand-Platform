import type { Metadata } from 'next';
import { createServerClient } from '@errand/api-client/server';
import { OrdersBoard } from '@/components/orders/orders-board';
import { LockedState } from '@/components/ahia/gate';
import { PageHeader } from '@/components/ahia/display';
import { ErrorState } from '@/components/ahia/states';
import { featureLock, getVendorContext } from '@/lib/vendor';

export const metadata: Metadata = { title: 'Orders' };

export default async function OrdersPage() {
  const lock = await featureLock('orders');
  if (lock) return <LockedState feature="orders" reason={lock.reason} />;

  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  const { data, error } = await sb
    .from('vendor_orders_queue')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('placed_at', { ascending: false })
    .limit(200);

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Orders"
        description="Accept, prepare, hand over."
        info="New orders arrive on their own — there is no need to refresh. Accept within five minutes or the order goes back to the platform automatically."
      />
      {error ? (
        <ErrorState message="Could not load your orders. Refresh to try again." />
      ) : (
        <OrdersBoard vendorId={vendorId} initialOrders={data ?? []} />
      )}
    </div>
  );
}
